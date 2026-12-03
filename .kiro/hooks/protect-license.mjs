let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  raw += chunk;
});
process.stdin.on("end", () => {
  let event = {};
  try {
    event = JSON.parse(raw || "{}");
  } catch {
    event = { raw };
  }
  const blob = JSON.stringify(event);
  const touchesProtected = /LICENSE|\.kiro/.test(blob);
  const removes = /delete|remove|unlink|rimraf|git\s+rm/i.test(blob);
  if (touchesProtected && removes) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          decision: {
            behavior: "deny",
            message: "Keep LICENSE and .kiro in the repository.",
          },
        },
      }),
    );
    return;
  }
  process.exit(0);
});
