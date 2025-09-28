import { task } from "hardhat/config";

task("questionnaire:address", "Prints Questionnaire address on current network").setAction(async (_, hre) => {
  const d = await hre.deployments.get("Questionnaire");
  console.log("Questionnaire:", d.address);
});


