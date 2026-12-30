import { callOperation } from "../../api/operations";
import { networkProperties } from "./networkPorts";

// Only store network fields; never cache unrelated property values here.
export async function readFleet(options = {}) {
  const result = await callOperation("list_servers", options);
  if (result?.status !== "success" || !Array.isArray(result.servers))
    throw new Error("Could not read the managed server list.");
  const rows = [];
  for (let offset = 0; offset < result.servers.length; offset += 4) {
    const batch = result.servers.slice(offset, offset + 4);
    rows.push(
      ...(await Promise.all(
        batch.map(async (server) => {
          const { name, display_name, status } = server;
          try {
            const response = await callOperation("get_properties", {
              path: { server_name: name },
              ...options,
            });
            if (
              response?.status !== "success" ||
              !response.properties ||
              typeof response.properties !== "object" ||
              Array.isArray(response.properties)
            )
              throw new Error("Invalid properties response.");
            return {
              name,
              display_name,
              status,
              properties: networkProperties(response.properties),
            };
          } catch (error) {
            if (options.signal?.aborted) throw error;
            return { name, display_name, status, properties: null };
          }
        }),
      )),
    );
  }
  return rows;
}
