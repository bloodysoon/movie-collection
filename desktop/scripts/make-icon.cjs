// Renders build/icon.svg into build/icon.ico (npm run icon).
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const SIZES = [256, 128, 64, 48, 32, 24, 16];
const build = path.join(__dirname, "..", "build");

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(build, "icon.svg"), "utf8");
  const win = new BrowserWindow({ show: false });
  await win.loadURL("data:text/html,<body>");
  const images = await win.webContents.executeJavaScript(`(async () => {
    const image = new Image();
    image.src = "data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}";
    await image.decode();
    return ${JSON.stringify([1024, ...SIZES])}.map((size) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
      const context = canvas.getContext("2d");
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, size, size);
      return canvas.toDataURL("image/png").split(",")[1];
    });
  })()`);
  const [large, ...pngs] = images.map((data) => Buffer.from(data, "base64"));
  fs.writeFileSync(path.join(build, "icon.png"), large);

  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach((png, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(SIZES[i] % 256, entry);
    header.writeUInt8(SIZES[i] % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  fs.writeFileSync(path.join(build, "icon.ico"), Buffer.concat([header, ...pngs]));
  app.quit();
});
