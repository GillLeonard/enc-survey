import { task } from "hardhat/config";

task("survey:address", "Prints Survey address on current network").setAction(async (_, hre) => {
  const d = await hre.deployments.get("Survey");
  console.log("Survey:", d.address);
});


