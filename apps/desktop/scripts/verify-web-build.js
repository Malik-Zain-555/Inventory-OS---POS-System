"use strict";

const fs = require("node:fs");
const path = require("node:path");

const webBuild = path.resolve(__dirname, "..", "..", "mobile", "dist");
const indexHtml = path.join(webBuild, "index.html");

if (!fs.existsSync(indexHtml)) {
  console.error(
    [
      "Missing Expo web build for Inventory OS desktop.",
      "",
      "Run this from the repository root before packaging:",
      "  npm run mobile:export",
    ].join("\n"),
  );
  process.exit(1);
}

console.log(`Verified desktop web build: ${indexHtml}`);
