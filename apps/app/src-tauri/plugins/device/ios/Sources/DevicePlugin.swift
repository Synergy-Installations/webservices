import AuthenticationServices
import QuickLook
import SwiftRs
import Tauri
import UIKit
import WebKit

class FileArgs: Decodable {
  let path: String
  let mime: String
}

class SignInArgs: Decodable {
  let url: String
  let scheme: String
}

class DevicePlugin: Plugin, UIDocumentPickerDelegate, QLPreviewControllerDataSource,
  ASWebAuthenticationPresentationContextProviding
{
  private var saving: Invoke?
  private var shown: URL?
  private var session: ASWebAuthenticationSession?

  @objc public override func load(webview: WKWebView) {
    super.load(webview: webview)
    webview.allowsBackForwardNavigationGestures = true
    webview.allowsLinkPreview = false
    // Tauri puts the page into the window only after this.
    DispatchQueue.main.async { self.coverStatusBar(over: webview) }
  }

  /// The page scrolls up to the edge of the screen. Without a cover its text
  /// runs through the clock, above the bar that stays in place.
  private func coverStatusBar(over webview: WKWebView) {
    guard let screen = webview.superview else { return }
    let cover = UIView()
    cover.backgroundColor = .white
    cover.isUserInteractionEnabled = false
    cover.translatesAutoresizingMaskIntoConstraints = false
    screen.addSubview(cover)
    NSLayoutConstraint.activate([
      cover.topAnchor.constraint(equalTo: screen.topAnchor),
      cover.leadingAnchor.constraint(equalTo: screen.leadingAnchor),
      cover.trailingAnchor.constraint(equalTo: screen.trailingAnchor),
      cover.bottomAnchor.constraint(equalTo: screen.safeAreaLayoutGuide.topAnchor),
    ])
  }

  /// The system's own sheet for signing in, over the app. It shares its
  /// session with Safari and hands back the link with our scheme.
  @objc public func signIn(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(SignInArgs.self)
    guard let url = URL(string: args.url) else {
      invoke.reject("Not an address")
      return
    }
    DispatchQueue.main.async {
      self.session?.cancel()
      let session = ASWebAuthenticationSession(url: url, callbackURLScheme: args.scheme) {
        link, error in
        self.session = nil
        if let link = link {
          invoke.resolve(["url": link.absoluteString])
        } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
          invoke.resolve([:])
        } else {
          invoke.reject(error?.localizedDescription ?? "Signing in did not work")
        }
      }
      session.presentationContextProvider = self
      self.session = session
      if !session.start() {
        self.session = nil
        invoke.reject("The sheet for signing in could not be opened")
      }
    }
  }

  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    return manager.viewController?.view.window ?? ASPresentationAnchor()
  }

  /// Shows a file over the app, with the system's own buttons for passing on.
  @objc public func openFile(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(FileArgs.self)
    present(invoke) {
      self.shown = URL(fileURLWithPath: args.path)
      let preview = QLPreviewController()
      preview.dataSource = self
      invoke.resolve(["status": "done"])
      return preview
    }
  }

  func numberOfPreviewItems(in controller: QLPreviewController) -> Int {
    return shown == nil ? 0 : 1
  }

  func previewController(_ controller: QLPreviewController, previewItemAt index: Int)
    -> QLPreviewItem
  {
    return shown! as NSURL
  }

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
