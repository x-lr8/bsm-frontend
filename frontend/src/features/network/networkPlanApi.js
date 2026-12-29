import { callOperation } from "../../api/operations";
import { EMPTY_PLAN, validatePlan } from "./networkPorts";

export const PLAN_QUERY_KEY = ["network-deployment-plan"];

export async function readPlan(options) {
  const response = await callOperation("get_settings", options);
  if (
    response?.status !== "success" ||
    !response.settings ||
    typeof response.settings !== "object"
  )
    throw new Error("Deployment plan could not be read.");
  const raw = response.settings.custom?.network_port_plan;
  if (raw === undefined || raw === null) return EMPTY_PLAN;
  const checked = validatePlan(raw);
  if (!checked.plan)
    throw new Error(
      `Saved deployment plan is invalid: ${checked.error} Review the custom setting in Global Settings.`,
    );
  return checked.plan;
}
