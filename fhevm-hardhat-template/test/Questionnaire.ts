import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

import { Questionnaire, Questionnaire__factory } from "../types";

describe("Questionnaire", function () {
  let deployer: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let contract: Questionnaire;
  let address: string;

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn(`This hardhat test suite cannot run on Sepolia Testnet`);
      this.skip();
    }

    [deployer, alice, bob] = await ethers.getSigners();
    const factory = (await ethers.getContractFactory("Questionnaire")) as Questionnaire__factory;
    contract = (await factory.deploy()) as Questionnaire;
    address = await contract.getAddress();
  });

  it("create form and submit single choice", async function () {
    const now = BigInt(Math.floor(Date.now() / 1000) - 60);
    const end = now + BigInt(3600);

    const qtypes = [0]; // Single
    const prompts = ["Your favorite color?"];
    const options = [["Red", "Green", "Blue"]];

    const txCreate = await contract.createForm(Number(now), Number(end), qtypes, prompts, options);
    await txCreate.wait();

    const formId = 0;

    // encrypt 1
    const encOne = await fhevm.createEncryptedInput(address, alice.address).add32(1).encrypt();

    const optionIndexesPerQuestion = [[1]]; // choose "Green"
    const encryptedOnesPerQuestion = [[encOne.handles[0]]];
    const proofsPerQuestion = [[encOne.inputProof]];
    const textHashes = [ethers.ZeroHash];

    const txSubmit = await contract.connect(alice).submit(
      formId,
      optionIndexesPerQuestion,
      encryptedOnesPerQuestion,
      proofsPerQuestion,
      textHashes
    );
    await txSubmit.wait();

    const encCount = await contract.getOptionCount(formId, 0, 1);
    const clear = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encCount,
      address,
      alice
    );
    expect(clear).to.eq(1);
  });
});


