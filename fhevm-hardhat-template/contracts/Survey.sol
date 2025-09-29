// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {SepoliaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title FHE Survey DApp Contract (single file)
/// @notice Implements encrypted option counters with FHEVM. Text answers are stored as on-chain hashes.
/// @dev Follows Zama counter sample patterns: FHE.fromExternal, FHE.add, and FHE.allow.
contract Survey is SepoliaConfig {
    enum QuestionType { Single, Multiple, Text }

    struct Question {
        QuestionType questionType;
        string promptText;
        string[] choiceOptions; // empty for Text
        euint32[] optionTally; // one per option (Single/Multiple); empty for Text
        euint32 textResponseTally; // for Text questions, counts number of submissions
    }

    struct Form {
        address owner;
        uint64 startAt;
        uint64 endAt;
        Question[] questionsList;
        mapping(address => bool) hasResponded;
        address[] allowedViewers; // extra addresses allowed to decrypt
        mapping(address => bool) isViewerAllowed;
    }

    // Text answers are stored as hash per user to prove submission integrity
    // formId => questionIndex => user => keccak256(answer)
    mapping(uint256 => mapping(uint256 => mapping(address => bytes32))) public textAnswerHashesByUser;

    Form[] private _formsStore;

    event FormCreated(uint256 indexed formIdValue, address indexed formCreator, uint64 startTimestamp, uint64 endTimestamp);
    event AuthorizedViewerAdded(uint256 indexed formIdValue, address indexed viewerAddress);
    event AuthorizedViewerRemoved(uint256 indexed formIdValue, address indexed viewerAddress);
    event Submitted(uint256 indexed formIdValue, address indexed respondentAddress);

    modifier onlyCreator(uint256 formIdParam) {
        require(formIdParam < _formsStore.length, "Invalid formId");
        require(_formsStore[formIdParam].owner == msg.sender, "Only creator");
        _;
    }

    function totalForms() external view returns (uint256) {
        return _formsStore.length;
    }

    function getFormMeta(uint256 formIdParam) external view returns (address formCreator, uint64 startTimestamp, uint64 endTimestamp, uint256 questionsCount) {
        require(formIdParam < _formsStore.length, "Invalid formId");
        Form storage formRef = _formsStore[formIdParam];
        return (formRef.owner, formRef.startAt, formRef.endAt, formRef.questionsList.length);
    }

    function getQuestion(uint256 formIdParam, uint256 questionIndexParam) external view returns (
        QuestionType outQuestionType,
        string memory outPromptText,
        string[] memory outOptions,
        uint256 outNumOptions
    ) {
        require(formIdParam < _formsStore.length, "Invalid formId");
        Form storage formRef = _formsStore[formIdParam];
        require(questionIndexParam < formRef.questionsList.length, "Invalid qIndex");
        Question storage questionRef = formRef.questionsList[questionIndexParam];
        return (questionRef.questionType, questionRef.promptText, questionRef.choiceOptions, questionRef.choiceOptions.length);
    }

    /// @notice Return encrypted counter for a specific option
    function getOptionCount(uint256 formIdParam, uint256 questionIndexParam, uint256 optionIndexParam) external view returns (euint32) {
        require(formIdParam < _formsStore.length, "Invalid formId");
        Form storage formRef = _formsStore[formIdParam];
        require(questionIndexParam < formRef.questionsList.length, "Invalid qIndex");
        Question storage questionRef = formRef.questionsList[questionIndexParam];
        require(questionRef.questionType != QuestionType.Text, "Text question has no options");
        require(optionIndexParam < questionRef.optionTally.length, "Invalid optIndex");
        return questionRef.optionTally[optionIndexParam];
    }

    /// @notice Return encrypted counter for text responses (number of submissions)
    function getTextResponsesCount(uint256 formIdParam, uint256 questionIndexParam) external view returns (euint32) {
        require(formIdParam < _formsStore.length, "Invalid formId");
        Form storage formRef = _formsStore[formIdParam];
        require(questionIndexParam < formRef.questionsList.length, "Invalid qIndex");
        Question storage questionRef = formRef.questionsList[questionIndexParam];
        require(questionRef.questionType == QuestionType.Text, "Not a text question");
        return questionRef.textResponseTally;
    }

    function createForm(
        uint64 startTimestamp,
        uint64 endTimestamp,
        QuestionType[] calldata questionTypes,
        string[] calldata promptTexts,
        string[][] calldata optionsPerQuestion
    ) external returns (uint256 formId) {
        require(questionTypes.length == promptTexts.length, "array length");
        require(questionTypes.length == optionsPerQuestion.length, "array length");
        require(endTimestamp == 0 || endTimestamp > startTimestamp, "end>start");

        formId = _formsStore.length;
        Form storage formRef = _formsStore.push();
        formRef.owner = msg.sender;
        formRef.startAt = startTimestamp;
        formRef.endAt = endTimestamp;

        for (uint256 questionIdx = 0; questionIdx < questionTypes.length; questionIdx++) {
            Question storage questionRef = formRef.questionsList.push();
            questionRef.questionType = questionTypes[questionIdx];
            questionRef.promptText = promptTexts[questionIdx];
            if (questionRef.questionType == QuestionType.Text) {
                // counts initialized to zero-handle (bytes32(0))
            } else {
                string[] memory optionSet = optionsPerQuestion[questionIdx];
                for (uint256 optionIdx = 0; optionIdx < optionSet.length; optionIdx++) {
                    questionRef.choiceOptions.push(optionSet[optionIdx]);
                    questionRef.optionTally.push(); // zero handle
                }
            }
        }

        emit FormCreated(formId, msg.sender, startTimestamp, endTimestamp);
    }

    function addAuthorizedViewer(uint256 formIdParam, address viewerAddress) external onlyCreator(formIdParam) {
        Form storage formRef = _formsStore[formIdParam];
        if (!formRef.isViewerAllowed[viewerAddress]) {
            formRef.isViewerAllowed[viewerAddress] = true;
            formRef.allowedViewers.push(viewerAddress);
            emit AuthorizedViewerAdded(formIdParam, viewerAddress);
        }
    }

    function removeAuthorizedViewer(uint256 formIdParam, address viewerAddress) external onlyCreator(formIdParam) {
        Form storage formRef = _formsStore[formIdParam];
        if (formRef.isViewerAllowed[viewerAddress]) {
            formRef.isViewerAllowed[viewerAddress] = false;
            emit AuthorizedViewerRemoved(formIdParam, viewerAddress);
        }
    }

    /// @notice Submit encrypted answers. Each increment value must be an encrypted constant 1.
    /// @param optionIndexMatrix Per question, list of option indexes to increment.
    /// @param encryptedOnesByQuestion Per question, encrypted constant 1 values corresponding to indexes.
    /// @param inputProofsByQuestion Per question, input proofs corresponding to encrypted ones.
    /// @param textAnswerHashesByQuestion Per question, keccak256 hashes for text answers (empty for non-text).
    function submit(
        uint256 formIdParam,
        uint256[][] calldata optionIndexMatrix,
        externalEuint32[][] calldata encryptedOnesByQuestion,
        bytes[][] calldata inputProofsByQuestion,
        bytes32[] calldata textAnswerHashesByQuestion
    ) external {
        require(formIdParam < _formsStore.length, "Invalid formId");
        Form storage formRef = _formsStore[formIdParam];
        require(!formRef.hasResponded[msg.sender], "Already submitted");

        // time window
        if (formRef.startAt != 0) {
            require(block.timestamp >= formRef.startAt, "Not started");
        }
        if (formRef.endAt != 0) {
            require(block.timestamp <= formRef.endAt, "Ended");
        }

        require(optionIndexMatrix.length == formRef.questionsList.length, "bad length");
        require(encryptedOnesByQuestion.length == formRef.questionsList.length, "bad length");
        require(inputProofsByQuestion.length == formRef.questionsList.length, "bad length");
        require(textAnswerHashesByQuestion.length == formRef.questionsList.length, "bad length");

        for (uint256 questionIdx = 0; questionIdx < formRef.questionsList.length; questionIdx++) {
            Question storage questionRef = formRef.questionsList[questionIdx];
            if (questionRef.questionType == QuestionType.Text) {
                bytes32 digest = textAnswerHashesByQuestion[questionIdx];
                if (digest != bytes32(0)) {
                    textAnswerHashesByUser[formIdParam][questionIdx][msg.sender] = digest;
                    // increment text response count by 1 (encrypted)
                    require(encryptedOnesByQuestion[questionIdx].length == 1, "text expects one enc 1");
                    require(inputProofsByQuestion[questionIdx].length == 1, "text expects one proof");
                    euint32 encryptedOne = FHE.fromExternal(encryptedOnesByQuestion[questionIdx][0], inputProofsByQuestion[questionIdx][0]);
                    questionRef.textResponseTally = FHE.add(questionRef.textResponseTally, encryptedOne);
                    _allowAll(questionRef.textResponseTally, formRef);
                }
                continue;
            }

            // Single or Multiple
            uint256[] calldata optionIndexList = optionIndexMatrix[questionIdx];
            externalEuint32[] calldata encryptedOnes = encryptedOnesByQuestion[questionIdx];
            bytes[] calldata inputProofs = inputProofsByQuestion[questionIdx];
            require(optionIndexList.length == encryptedOnes.length && encryptedOnes.length == inputProofs.length, "len mismatch");
            for (uint256 incIdx = 0; incIdx < optionIndexList.length; incIdx++) {
                uint256 optionIdx = optionIndexList[incIdx];
                require(optionIdx < questionRef.optionTally.length, "bad opt");
                euint32 encryptedOne = FHE.fromExternal(encryptedOnes[incIdx], inputProofs[incIdx]);
                questionRef.optionTally[optionIdx] = FHE.add(questionRef.optionTally[optionIdx], encryptedOne);
                _allowAll(questionRef.optionTally[optionIdx], formRef);
            }
        }

        formRef.hasResponded[msg.sender] = true;
        emit Submitted(formIdParam, msg.sender);
    }

    function _allowAll(euint32 encryptedValue, Form storage formRef) internal {
        // allow the contract itself and the creator
        FHE.allowThis(encryptedValue);
        FHE.allow(encryptedValue, formRef.owner);
        // allow all authorized viewers
        address[] storage currentViewers = formRef.allowedViewers;
        unchecked {
            for (uint256 idx = 0; idx < currentViewers.length; idx++) {
                address viewerAddress = currentViewers[idx];
                if (formRef.isViewerAllowed[viewerAddress]) {
                    FHE.allow(encryptedValue, viewerAddress);
                }
            }
        }
    }
}


