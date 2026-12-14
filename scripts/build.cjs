const esbuild = require("esbuild");
const fs = require("fs");
fs.mkdirSync("dist", { recursive: true });
require('./pet-resources.cjs')();
require('./copy-tree.cjs')('assets/personas', 'dist/personas');
esbuild.buildSync({
  entryPoints: ["src/app.mjs"],
  bundle: true,
  outfile: "dist/app.js",
  platform: "browser",
  target: "chrome120",
  inject: ["src/browser-globals.mjs"],
});
fs.copyFileSync("src/index.html", "dist/index.html");
const styles = ["style.css", "planner-header.css", "agenda-layout.css"];
fs.writeFileSync("dist/style.css", styles.map(name => fs.readFileSync("src/" + name, "utf8")).join("\n"));
// Carry third-party dependency license text into both distributables.
const path = require("path");
let notices = "J人日程APP：第三方许可声明\n";
function notice(dir) {
  if (!fs.existsSync(path.join(dir, "package.json"))) return;
  const p = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  for (const name of fs.readdirSync(dir)) {
    if (
      /^(licen[cs]e|notice)(\.|$)/i.test(name) &&
      fs.statSync(path.join(dir, name)).isFile()
    )
      notices +=
        "\n\n### " +
        p.name +
        " " +
        p.version +
        " / " +
        name +
        "\n" +
        fs.readFileSync(path.join(dir, name), "utf8");
  }
}
for (const entry of fs.readdirSync("node_modules", { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = path.join("node_modules", entry.name);
  if (entry.name.startsWith("@"))
    for (const name of fs.readdirSync(dir)) notice(path.join(dir, name));
  else notice(dir);
}
fs.writeFileSync("dist/THIRD_PARTY_NOTICES.txt", notices);
fs.mkdirSync("release", { recursive: true });
function releaseDoc(source, destination) {
  const content = fs
    .readFileSync(source, "utf8")
    .replace(
      /\]\((DEVELOPMENT|USAGE|ARCHITECTURE|CHANGELOG)\.md\)/g,
      "](../docs/$1.md)",
    );
  fs.writeFileSync(destination, content);
}
releaseDoc("docs/USAGE.md", "release/使用说明.md");
releaseDoc("docs/DEVELOPMENT.md", "release/开发指引.md");
fs.copyFileSync("docs/CHANGELOG.md", "release/更新说明.md");
