// Optional artwork refresh, run with Electron. Normal builds use the checked-in icons.
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const catalog = require("../src/persona-catalog.json");
const kit = path.resolve(__dirname, "../../J人形象设计");
const destination = path.resolve(__dirname, "../assets/personas");
const sizes = [16, 24, 32, 48, 64, 128, 256];

// Windows ICO stores each PNG at its native resolution after the directory.
function iconFile(images) {
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  const pngs = sizes.map((size, index) => {
    const png = images[size];
    const pos = 6 + 16 * index;
    header[pos] = header[pos + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, pos + 4);
    header.writeUInt16LE(32, pos + 6);
    header.writeUInt32LE(png.length, pos + 8);
    header.writeUInt32LE(offset, pos + 12);
    offset += png.length;
    return png;
  });
  return Buffer.concat([header, ...pngs]);
}

// Runs inside an isolated, hidden Chromium renderer using the kit's own calendar badge.
async function renderIcons(id, sizes) {
  async function raster(svg, dimension, inset = 0) {
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = dimension;
    const size = dimension - 2 * inset;
    canvas.getContext("2d").drawImage(image, inset, inset, size, size);
    return canvas.toDataURL().split(",")[1];
  }
  const svg = JAppIcons.svg(id, "schedule");
  const icons = {};
  for (const size of sizes) icons[size] = await raster(svg, size);
  const foreground = JAppIcons.svg(id, "schedule", { transparent: true });
  icons.android = await raster(foreground, 432, 108);
  return icons;
}

async function run() {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await win.loadURL("about:blank");
  const source = name => fs.readFileSync(path.join(kit, "src", name), "utf8");
  const characters = await win.webContents.executeJavaScript([
    source("team-characters.js"),
    "window.JPersona = window.JTeamPersona;",
    source("app-icons.js"),
    "JPersona.characters",
  ].join("\n"));
  const sources = JSON.parse(fs.readFileSync(path.join(kit, "references/team-sources.json"), "utf8"));
  for (const [id, name] of catalog) {
    const character = characters.find(c => c.id === id);
    if (character?.name !== name || !sources.some(c => c.id === id)) {
      throw Error("Missing character or attribution for " + id);
    }
    const dir = path.join(destination, id);
    fs.mkdirSync(dir, { recursive: true });
    if (id.endsWith("J")) {
      const schedule = path.join(kit, "app-icons", id, "schedule");
      for (const file of ["icon-256.png", "app.ico", "android-foreground.png"]) {
        fs.copyFileSync(path.join(schedule, file), path.join(dir, file));
      }
      fs.copyFileSync(path.join(schedule, "android/res/values/j_app_colors.xml"), path.join(dir, "colors.xml"));
      continue;
    }
    const params = JSON.stringify([id, sizes]);
    const result = await win.webContents.executeJavaScript("(" + renderIcons.toString() + ")(..." + params + ")");
    const images = {};
    for (const [key, data] of Object.entries(result)) images[key] = Buffer.from(data, "base64");
    fs.writeFileSync(path.join(dir, "icon-256.png"), images[256]);
    fs.writeFileSync(path.join(dir, "app.ico"), iconFile(images));
    fs.writeFileSync(path.join(dir, "android-foreground.png"), images.android);
    fs.writeFileSync(path.join(dir, "colors.xml"),
      '<resources><color name="j_app_background">' + character.light + '</color></resources>');
  }
  fs.writeFileSync(path.join(destination, "sources.json"), JSON.stringify(sources, null, 2) + "\n");
  console.log("Imported " + catalog.length + " calendar icon sets.");
}

app.disableHardwareAcceleration();
app.setPath("userData", fs.mkdtempSync(path.join(os.tmpdir(), "schedule-icons-")));
app.whenReady().then(run).then(() => app.exit(0)).catch(error => {
  console.error(error);
  app.exit(1);
});
