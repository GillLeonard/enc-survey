import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployed = await deploy("Survey", {
    from: deployer,
    log: true,
  });

  // 兼容旧前端脚本：复制一份 Questionnaire.json
  const fs = await import("fs");
  const path = await import("path");
  const networkName = hre.network.name;
  const deploymentsDir = hre.config.paths.deployments;
  const dir = path.join(deploymentsDir, networkName);
  try {
    const surveyJsonPath = path.join(dir, "Survey.json");
    const questionnaireJsonPath = path.join(dir, "Questionnaire.json");
    if (fs.existsSync(surveyJsonPath)) {
      const data = fs.readFileSync(surveyJsonPath, "utf-8");
      fs.writeFileSync(questionnaireJsonPath, data, "utf-8");
    }
  } catch (e) {
    console.warn("compat Questionnaire.json write failed:", e);
  }
  console.log(`Survey contract: `, deployed.address);
};
export default func;
func.id = "deploy_survey"; // id required to prevent reexecution
func.tags = ["Survey"];


