import AppKit

// This helper only displays launcher messages. EOF removes the menu item.
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
item.button?.title = "dMix Syncing"
let menu = NSMenu()
let detail = NSMenuItem(title: "Waiting for the bridge", action: nil, keyEquivalent: "")
menu.addItem(detail)
item.menu = menu
DispatchQueue.global().async {
    while let line = readLine() {
        let fields = line.split(separator: "\t", maxSplits: 1)
        guard fields.count == 2 else { continue }
        let title = String(fields[0]), description = String(fields[1])
        DispatchQueue.main.async {
            item.button?.title = "dMix " + title
            item.button?.toolTip = description
            item.button?.setAccessibilityLabel("dMix " + title + ", " + description)
            detail.title = description
        }
    }
    DispatchQueue.main.async { app.terminate(nil) }
}
app.run()
