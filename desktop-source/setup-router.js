import { saveOpenRouterKey } from "./ai-config.js";
import { ai, chooseResearchLink } from "./services.js";
const key = (process.env.SCOUT_NEW_KEY || "").trim();
try {
  saveOpenRouterKey(key);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
console.log("Saved. Testing free text generation and Perplexity decisions.");
try {
  const reply = await ai("Return JSON with ok set to true.", {});
  if (reply.ok !== true) throw Error("Unexpected response");
  const decision = await chooseResearchLink({ goal: "Test model setup", links: [] });
  if (decision.next !== -1) throw Error("Unexpected decision response");
  console.log("Free text and Perplexity decision models responded successfully.");
} catch (e) {
  console.error(
    "Settings saved, but an OpenRouter model check failed. " +
      (e.message.match(/HTTP \d+/)?.[0] ||
        "Check network, key and free model availability."),
  );
  process.exitCode = 1;
}
