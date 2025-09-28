// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {SepoliaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title FHE Questionnaire DApp Contract (single file)
/// @notice Implements encrypted option counters with FHEVM. Text answers are stored as on-chain hashes.
/// @dev Follows Zama counter sample patterns: FHE.fromExternal, FHE.add, and FHE.allow.
contract Questionnaire is SepoliaConfig {
    enum QuestionType { Single, Multiple, Text }

    struct Question {
        QuestionType qtype;
        string prompt;
        string[] options; // empty for Text
        euint32[] optionCounts; // one per option (Single/Multiple); empty for Text
        euint32 textResponsesCount; // for Text questions, counts number of submissions
    }

    struct Form {
        address creator;
        uint64 startTime;
        uint64 endTime;
        Question[] questions;
        mapping(address => bool) hasSubmitted;
        address[] authorizedViewers; // extra addresses allowed to decrypt
        mapping(address => bool) isAuthorizedViewer;
    }

    // Text answers are stored as hash per user to prove submission integrity
    // formId => questionIndex => user => keccak256(answer)
    mapping(uint256 => mapping(uint256 => mapping(address => bytes32))) public textAnswerHash;

    Form[] private _forms;

    event FormCreated(uint256 indexed formId, address indexed creator, uint64 startTime, uint64 endTime);
    event AuthorizedViewerAdded(uint256 indexed formId, address indexed viewer);
    event AuthorizedViewerRemoved(uint256 indexed formId, address indexed viewer);
    event Submitted(uint256 indexed formId, address indexed respondent);

    modifier onlyCreator(uint256 formId) {
        require(formId < _forms.length, "Invalid formId");
        require(_forms[formId].creator == msg.sender, "Only creator");
        _;
    }

    function totalForms() external view returns (uint256) {
        return _forms.length;
    }

    function getFormMeta(uint256 formId) external view returns (address creator, uint64 startTime, uint64 endTime, uint256 numQuestions) {
        require(formId < _forms.length, "Invalid formId");
        Form storage f = _forms[formId];
        return (f.creator, f.startTime, f.endTime, f.questions.length);
    }

    function getQuestion(uint256 formId, uint256 questionIndex) external view returns (
        QuestionType qtype,
        string memory prompt,
        string[] memory options,
        uint256 numOptions
    ) {
        require(formId < _forms.length, "Invalid formId");
        Form storage f = _forms[formId];
        require(questionIndex < f.questions.length, "Invalid qIndex");
        Question storage q = f.questions[questionIndex];
        return (q.qtype, q.prompt, q.options, q.options.length);
    }

    /// @notice Return encrypted counter for a specific option
    function getOptionCount(uint256 formId, uint256 questionIndex, uint256 optionIndex) external view returns (euint32) {
        require(formId < _forms.length, "Invalid formId");
        Form storage f = _forms[formId];
        require(questionIndex < f.questions.length, "Invalid qIndex");
        Question storage q = f.questions[questionIndex];
        require(q.qtype != QuestionType.Text, "Text question has no options");
        require(optionIndex < q.optionCounts.length, "Invalid optIndex");
        return q.optionCounts[optionIndex];
    }

    /// @notice Return encrypted counter for text responses (number of submissions)
    function getTextResponsesCount(uint256 formId, uint256 questionIndex) external view returns (euint32) {
        require(formId < _forms.length, "Invalid formId");
        Form storage f = _forms[formId];
        require(questionIndex < f.questions.length, "Invalid qIndex");
        Question storage q = f.questions[questionIndex];
        require(q.qtype == QuestionType.Text, "Not a text question");
        return q.textResponsesCount;
    }

    function createForm(
        uint64 startTime,
        uint64 endTime,
        QuestionType[] calldata qtypes,
        string[] calldata prompts,
        string[][] calldata optionsPerQuestion
    ) external returns (uint256 formId) {
        require(qtypes.length == prompts.length, "array length");
        require(qtypes.length == optionsPerQuestion.length, "array length");
        require(endTime == 0 || endTime > startTime, "end>start");

        formId = _forms.length;
        Form storage f = _forms.push();
        f.creator = msg.sender;
        f.startTime = startTime;
        f.endTime = endTime;

        for (uint256 i = 0; i < qtypes.length; i++) {
            Question storage q = f.questions.push();
            q.qtype = qtypes[i];
            q.prompt = prompts[i];
            if (q.qtype == QuestionType.Text) {
                // counts initialized to zero-handle (bytes32(0))
            } else {
                string[] memory opts = optionsPerQuestion[i];
                for (uint256 j = 0; j < opts.length; j++) {
                    q.options.push(opts[j]);
                    q.optionCounts.push(); // zero handle
                }
            }
        }

        emit FormCreated(formId, msg.sender, startTime, endTime);
    }

    function addAuthorizedViewer(uint256 formId, address viewer) external onlyCreator(formId) {
        Form storage f = _forms[formId];
        if (!f.isAuthorizedViewer[viewer]) {
            f.isAuthorizedViewer[viewer] = true;
            f.authorizedViewers.push(viewer);
            emit AuthorizedViewerAdded(formId, viewer);
        }
    }

    function removeAuthorizedViewer(uint256 formId, address viewer) external onlyCreator(formId) {
        Form storage f = _forms[formId];
        if (f.isAuthorizedViewer[viewer]) {
            f.isAuthorizedViewer[viewer] = false;
            emit AuthorizedViewerRemoved(formId, viewer);
        }
    }

    /// @notice Submit encrypted answers. Each increment value must be an encrypted constant 1.
    /// @param optionIndexesPerQuestion Per question, list of option indexes to increment.
    /// @param encryptedOnesPerQuestion Per question, encrypted constant 1 values corresponding to indexes.
    /// @param inputProofsPerQuestion Per question, input proofs corresponding to encrypted ones.
    /// @param textAnswerHashes Per question, keccak256 hashes for text answers (empty for non-text).
    function submit(
        uint256 formId,
        uint256[][] calldata optionIndexesPerQuestion,
        externalEuint32[][] calldata encryptedOnesPerQuestion,
        bytes[][] calldata inputProofsPerQuestion,
        bytes32[] calldata textAnswerHashes
    ) external {
        require(formId < _forms.length, "Invalid formId");
        Form storage f = _forms[formId];
        require(!f.hasSubmitted[msg.sender], "Already submitted");

        // time window
        if (f.startTime != 0) {
            require(block.timestamp >= f.startTime, "Not started");
        }
        if (f.endTime != 0) {
            require(block.timestamp <= f.endTime, "Ended");
        }

        require(optionIndexesPerQuestion.length == f.questions.length, "bad length");
        require(encryptedOnesPerQuestion.length == f.questions.length, "bad length");
        require(inputProofsPerQuestion.length == f.questions.length, "bad length");
        require(textAnswerHashes.length == f.questions.length, "bad length");

        for (uint256 qi = 0; qi < f.questions.length; qi++) {
            Question storage q = f.questions[qi];
            if (q.qtype == QuestionType.Text) {
                bytes32 h = textAnswerHashes[qi];
                if (h != bytes32(0)) {
                    textAnswerHash[formId][qi][msg.sender] = h;
                    // increment text response count by 1 (encrypted)
                    require(encryptedOnesPerQuestion[qi].length == 1, "text expects one enc 1");
                    require(inputProofsPerQuestion[qi].length == 1, "text expects one proof");
                    euint32 plusOne = FHE.fromExternal(encryptedOnesPerQuestion[qi][0], inputProofsPerQuestion[qi][0]);
                    q.textResponsesCount = FHE.add(q.textResponsesCount, plusOne);
                    _allowAll(q.textResponsesCount, f);
                }
                continue;
            }

            // Single or Multiple
            uint256[] calldata optIdxs = optionIndexesPerQuestion[qi];
            externalEuint32[] calldata encs = encryptedOnesPerQuestion[qi];
            bytes[] calldata proofs = inputProofsPerQuestion[qi];
            require(optIdxs.length == encs.length && encs.length == proofs.length, "len mismatch");
            for (uint256 k = 0; k < optIdxs.length; k++) {
                uint256 oi = optIdxs[k];
                require(oi < q.optionCounts.length, "bad opt");
                euint32 plusOne = FHE.fromExternal(encs[k], proofs[k]);
                q.optionCounts[oi] = FHE.add(q.optionCounts[oi], plusOne);
                _allowAll(q.optionCounts[oi], f);
            }
        }

        f.hasSubmitted[msg.sender] = true;
        emit Submitted(formId, msg.sender);
    }

    function _allowAll(euint32 v, Form storage f) internal {
        // allow the contract itself and the creator
        FHE.allowThis(v);
        FHE.allow(v, f.creator);
        // allow all authorized viewers
        address[] storage viewers = f.authorizedViewers;
        unchecked {
            for (uint256 i = 0; i < viewers.length; i++) {
                address viewer = viewers[i];
                if (f.isAuthorizedViewer[viewer]) {
                    FHE.allow(v, viewer);
                }
            }
        }
    }
}


