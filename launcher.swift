import AppKit
import CryptoKit
import Foundation

final class Launcher: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let resources = Bundle.main.resourceURL else { NSApp.terminate(nil); return }
        let browser = resources.appendingPathComponent("chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
        let extensionURL = resources.appendingPathComponent("extension").resolvingSymlinksInPath()
        let profile = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/直播录制台/ChromeProfile")
        try? FileManager.default.createDirectory(at: profile, withIntermediateDirectories: true)

        let digest = SHA256.hash(data: Data(extensionURL.path.utf8))
        let letters = Array("abcdefghijklmnop")
        let identifier = digest.prefix(16).map { byte in
            String(letters[Int(byte >> 4)]) + String(letters[Int(byte & 15)])
        }.joined()
        let dashboard = "chrome-extension://\(identifier)/dashboard.html"

        if !isBrowserRunning(profile: profile.path) {
            launch(browser, args: [
                "--user-data-dir=\(profile.path)", "--no-first-run", "--no-default-browser-check",
                "--disable-extensions-except=\(extensionURL.path)", "--load-extension=\(extensionURL.path)",
                "about:blank"
            ])
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
                self.launch(browser, args: ["--user-data-dir=\(profile.path)", dashboard])
                NSApp.terminate(nil)
            }
        } else {
            launch(browser, args: ["--user-data-dir=\(profile.path)", dashboard])
            NSApp.terminate(nil)
        }
    }

    private func launch(_ executable: URL, args: [String]) {
        let process = Process()
        process.executableURL = executable
        process.arguments = args
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        try? process.run()
    }

    private func isBrowserRunning(profile: String) -> Bool {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/ps")
        process.arguments = ["-axo", "command="]
        let output = Pipe()
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice
        do { try process.run() } catch { return false }
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        let text = String(data: data, encoding: .utf8) ?? ""
        return text.split(separator: "\n").contains { line in
            line.contains("Google Chrome for Testing") && line.contains("--user-data-dir=\(profile)") && !line.contains(" Helper")
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let delegate = Launcher()
app.delegate = delegate
app.run()
