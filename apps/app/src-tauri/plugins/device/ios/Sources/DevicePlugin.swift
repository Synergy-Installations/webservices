import SwiftRs
import Tauri
import UIKit

class FileArgs: Decodable {
  let path: String
  let mime: String
}

class DevicePlugin: Plugin, UIDocumentPickerDelegate {
  private var saving: Invoke?

  /// The "save to Files" dialog.
  @objc public func saveFile(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(FileArgs.self)
    present(invoke) {
      let picker = UIDocumentPickerViewController(
        forExporting: [URL(fileURLWithPath: args.path)], asCopy: true)
      picker.delegate = self
      self.saving?.resolve(["status": "cancelled"])
      self.saving = invoke
      return picker
    }
  }

  func documentPicker(
    _ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]
  ) {
    saving?.resolve(["status": "done"])
    saving = nil
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    saving?.resolve(["status": "cancelled"])
    saving = nil
  }

  /// The share sheet: mail, messenger, print, save.
  @objc public func shareFile(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(FileArgs.self)
    present(invoke) {
      let sheet = UIActivityViewController(
        activityItems: [URL(fileURLWithPath: args.path)], applicationActivities: nil)
      sheet.completionWithItemsHandler = { _, isDone, _, error in
        if let error = error {
          invoke.reject(error.localizedDescription)
        } else {
          invoke.resolve(["status": isDone ? "done" : "cancelled"])
        }
      }
      return sheet
    }
  }

  /// iOS says it itself when the build has no right to push.
  @objc public func canReceivePush(_ invoke: Invoke) {
    invoke.resolve(["value": true])
  }

  private func present(_ invoke: Invoke, _ make: @escaping () -> UIViewController) {
    DispatchQueue.main.async {
      guard let parent = self.manager.viewController else {
        invoke.reject("The app has no window")
        return
      }
      let child = make()
      // An iPad needs a place where the sheet points to.
      if let popover = child.popoverPresentationController {
        popover.sourceView = parent.view
        popover.sourceRect = CGRect(
          x: parent.view.bounds.midX, y: parent.view.bounds.midY, width: 0, height: 0)
        popover.permittedArrowDirections = []
      }
      parent.present(child, animated: true)
    }
  }
}

@_cdecl("init_plugin_device")
func initPlugin() -> Plugin {
  return DevicePlugin()
}
