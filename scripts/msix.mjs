// Builds the Microsoft Store package: src-tauri/target/msix/Turbo.Reader_<version>_<arch>.msix.
//
//   npm run msix                      build the app, then package it unsigned for the Store
//   npm run msix -- --no-build        package the exe already in target/release
//   npm run msix -- --cert dev.pfx    sign with a test certificate, to install it locally
//   npm run msix -- --arch arm64      stop unless the exe is built for arm64 (or x64)
//
// The architecture is the exe's own: x64 from an x64 PC, arm64 from an Arm one.
//
// Needs the winapp CLI: winget install microsoft.winappcli --source winget
// The Store signs the package itself, so an upload to Partner Center stays unsigned.

import { execFileSync } from "node:child_process"
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
const certAt = args.indexOf("--cert")
const cert = certAt >= 0 ? resolve(args[certAt + 1] ?? "") : null
if (certAt >= 0 && !args[certAt + 1]) throw new Error("--cert needs a .pfx path")
const archAt = args.indexOf("--arch")
const wanted = archAt >= 0 ? args[archAt + 1] : null
if (archAt >= 0 && !["x64", "arm64"].includes(wanted)) throw new Error("--arch needs x64 or arm64")

/** x64 or arm64, from a Windows binary's PE header, so a package can never be
    labelled for an architecture its exe was not built for. */
function exeArch(path) {
  const exe = readFileSync(path)
  const pe = exe.readUInt32LE(0x3c)
  if (exe.toString("latin1", 0, 2) !== "MZ" || exe.toString("latin1", pe, pe + 4) !== "PE\0\0")
    throw new Error(`${path} is not a Windows binary`)
  const machine = exe.readUInt16LE(pe + 4)
  const arch = { 0x8664: "x64", 0xaa64: "arm64" }[machine]
  if (!arch) throw new Error(`${path} is built for machine 0x${machine.toString(16)}, not x64 or arm64`)
  return arch
}

const run = (cmd, argv, opts = {}) =>
  execFileSync(cmd, argv, {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, WINAPP_CLI_TELEMETRY_OPTOUT: "1" },
    ...opts,
  })

const { version } = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8"))
// MSIX wants four parts, and the Store reserves the fourth: 0.32.0 -> 0.32.0.0.
const msixVersion = `${version.split("-")[0]}.0`
if (!/^\d+\.\d+\.\d+\.0$/.test(msixVersion)) throw new Error(`Cannot turn ${version} into an MSIX version`)

if (!args.includes("--no-build")) run("npm", ["run", "tauri", "--", "build", "--no-bundle"])

const out = join(root, "src-tauri/target/msix")
const stage = join(out, "stage")
rmSync(stage, { recursive: true, force: true })
mkdirSync(stage, { recursive: true })
const exe = join(root, "src-tauri/target/release/turbo-reader.exe")
const arch = exeArch(exe)
if (wanted && wanted !== arch) throw new Error(`The exe is ${arch}, not ${wanted}`)
copyFileSync(exe, join(stage, "turbo-reader.exe"))
cpSync(join(root, "msix/Assets"), join(stage, "Assets"), { recursive: true })
const manifest = readFileSync(join(root, "msix/Package.appxmanifest"), "utf8")
if (!manifest.includes('Version="0.0.0.0"')) throw new Error("Package.appxmanifest should carry the placeholder Version=\"0.0.0.0\"")
if (!manifest.includes('ProcessorArchitecture="x64"')) throw new Error("Package.appxmanifest should carry ProcessorArchitecture=\"x64\"")
writeFileSync(
  join(stage, "Package.appxmanifest"),
  manifest
    .replace('Version="0.0.0.0"', `Version="${msixVersion}"`)
    .replace('ProcessorArchitecture="x64"', `ProcessorArchitecture="${arch}"`),
)

const file = join(out, `Turbo.Reader_${version}_${arch}.msix`)
rmSync(file, { force: true })
run("winapp", [
  "package",
  stage,
  "--manifest",
  join(stage, "Package.appxmanifest"),
  "--output",
  file,
  ...(cert ? ["--cert", cert] : ["--no-sign"]),
])
console.log(`\nMSIX ${msixVersion} ${arch}: ${file}`)
