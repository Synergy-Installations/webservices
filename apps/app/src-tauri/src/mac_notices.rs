//! Notifications on a Mac, through the system's own framework.

use std::sync::mpsc::channel;

use block2::{DynBlock, RcBlock};
use objc2::{
    define_class, msg_send,
    rc::Retained,
    runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject},
    AnyThread, DefinedClass,
};
use objc2_foundation::{NSError, NSString};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNAuthorizationStatus, UNMutableNotificationContent, UNNotification,
    UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse,
    UNNotificationSettings, UNNotificationSound, UNUserNotificationCenter,
    UNUserNotificationCenterDelegate,
};

type OnClick = Box<dyn Fn(String) + Send + Sync>;

define_class!(
    // SAFETY: NSObject has no rules for its subclasses, and there is no `Drop`.
    #[unsafe(super(NSObject))]
    #[ivars = OnClick]
    struct Delegate;

    unsafe impl NSObjectProtocol for Delegate {}

    unsafe impl UNUserNotificationCenterDelegate for Delegate {
        /// Without this macOS stays silent while the app is in front.
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_present(
            &self,
            _center: &UNUserNotificationCenter,
            _notification: &UNNotification,
            done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
        ) {
            done.call((UNNotificationPresentationOptions::Banner
                | UNNotificationPresentationOptions::List
                | UNNotificationPresentationOptions::Sound,));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn was_clicked(
            &self,
            _center: &UNUserNotificationCenter,
            response: &UNNotificationResponse,
            done: &DynBlock<dyn Fn()>,
        ) {
            let link = response.notification().request().identifier();
            (self.ivars())(link.to_string());
            done.call(());
        }
    }
);

/// macOS only knows programs with a bundle; asking from any other one ends it.
pub fn is_possible() -> bool {
    std::env::current_exe()
        .is_ok_and(|program| program.to_string_lossy().contains(".app/Contents/MacOS/"))
}

/// Has to run while the app starts, so that a click may also start it.
pub fn listen(on_click: impl Fn(String) + Send + Sync + 'static) {
    let delegate = Delegate::alloc().set_ivars(Box::new(on_click) as OnClick);
    // SAFETY: the plain initialiser of NSObject.
    let delegate: Retained<Delegate> = unsafe { msg_send![super(delegate), init] };
    UNUserNotificationCenter::currentNotificationCenter()
        .setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    // The system keeps no hold of it, and it is needed until the end.
    std::mem::forget(delegate);
}

/// "granted", "denied" or "prompt". Waits, so not for the main thread.
pub fn permission() -> &'static str {
    let (tell, answer) = channel();
    let block = RcBlock::new(move |settings: std::ptr::NonNull<UNNotificationSettings>| {
        // SAFETY: valid for as long as the block runs.
        let _ = tell.send(unsafe { settings.as_ref() }.authorizationStatus());
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .getNotificationSettingsWithCompletionHandler(&block);
    match answer.recv() {
        Ok(UNAuthorizationStatus::NotDetermined) => "prompt",
        Ok(UNAuthorizationStatus::Authorized | UNAuthorizationStatus::Provisional) => "granted",
        _ => "denied",
    }
}

/// Waits until the person has answered, so not for the main thread.
pub fn ask() -> bool {
    let (tell, answer) = channel();
    let block = RcBlock::new(move |is_granted: Bool, _error: *mut NSError| {
        let _ = tell.send(is_granted.as_bool());
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .requestAuthorizationWithOptions_completionHandler(
            UNAuthorizationOptions::Alert
                | UNAuthorizationOptions::Sound
                | UNAuthorizationOptions::Badge,
            &block,
        );
    answer.recv().unwrap_or_default()
}

/// The link is also the name of the notification: a newer one for the same
/// page takes the place of the older one.
pub fn show(title: &str, body: &str, link: &str) {
    let content = UNMutableNotificationContent::new();
    content.setTitle(&NSString::from_str(title));
    content.setBody(&NSString::from_str(body));
    content.setSound(Some(&UNNotificationSound::defaultSound()));
    let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
        &NSString::from_str(link),
        &content,
        None,
    );
    UNUserNotificationCenter::currentNotificationCenter()
        .addNotificationRequest_withCompletionHandler(&request, None);
}
