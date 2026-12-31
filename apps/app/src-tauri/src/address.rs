//! Which pages belong into the app and where all others go.

use url::Url;

const LIVE: &str = "https://www.synergie.cc/at-AT/dashboard";
/// Languages of the site, as they stand at the start of a path.
const LOCALES: [&str; 2] = ["at-AT", "en"];
/// The app's own start page, see `../start`.
const LOCAL: &str = if cfg!(any(windows, target_os = "android")) {
    "http://tauri.localhost/"
} else {
    "tauri://localhost/"
};
/// Every company has its dashboard at `firma.synergie.cc` as well.
const COMPANIES: &str = ".synergie.cc";
/// Names of that kind that are no company.
const NO_COMPANY: [&str; 3] = ["www", "clerk", "accounts"];
/// Clerk checks here on the way to a page whether a session is still good.
const CLERK: [&str; 2] = ["clerk.synergie.cc", "accounts.synergie.cc"];
/// Clerk's check for robots runs in a frame, and on Apple's systems the app
/// is asked about frames as well.
const FRAMES: [&str; 1] = ["challenges.cloudflare.com"];

/// What is to happen with an address.
#[derive(Debug, PartialEq, Eq)]
pub enum Target {
    /// A page of the dashboard or the sign-in.
    Page,
    /// Belongs to such a page: a file, a step of signing in, the start page.
    Part,
    /// The front page of the site, where signing out leads to.
    Front,
    /// Everything else is for the normal browser, the mail program or the phone.
    Outside,
    /// Nothing a page may open.
    Nowhere,
}

/// The dashboard. A debug build may be compiled for another address with
/// `TAURI_SYNERGIE_URL` (a phone has no environment to read at run time, and
/// Xcode only passes on names that start with TAURI); a release build always
/// shows the live one.
pub fn start() -> Url {
    let address = match option_env!("TAURI_SYNERGIE_URL") {
        Some(other) if cfg!(debug_assertions) => other,
        _ => LIVE,
    };
    Url::parse(address).expect("TAURI_SYNERGIE_URL ist keine Adresse")
}

/// The page in the normal browser where a person signs in for the app.
pub fn login(challenge: &str) -> Url {
    let mut url = start();
    url.set_path("/app-anmeldung");
    url.set_query(None);
    url.query_pairs_mut().append_pair("challenge", challenge);
    url
}

/// The app's own page that goes on to `page` as soon as there is a connection.
pub fn waiting_for(page: &Url) -> Url {
    let mut url = Url::parse(LOCAL).expect("a fixed address");
    url.query_pairs_mut().append_pair("ziel", page.as_str());
    url
}

/// The same after a page failed: says so at once and waits before trying again.
pub fn waiting_after_failure(page: &Url) -> Url {
    let mut url = waiting_for(page);
    url.query_pairs_mut().append_pair("fehler", "1");
    url
}

/// The page a person wanted when `url` failed. On the way there Clerk leads
/// through an address of its own, which must not be where the app gets stuck.
#[cfg(any(windows, target_os = "android", test))]
pub fn wanted_behind(url: &Url) -> Option<Url> {
    match target_of(url) {
        Target::Page => Some(url.clone()),
        Target::Part if url.scheme().starts_with("http") && !url.as_str().starts_with(LOCAL) => {
            let next = url
                .query_pairs()
                .find(|(name, _)| name == "redirect_url")
                .and_then(|(_, next)| Url::parse(&next).ok())
                .filter(|next| target_of(next) == Target::Page);
            Some(next.unwrap_or_else(start))
        }
        _ => None,
    }
}

/// Address of the same site, also with the short name that leads to it.
fn is_own(url: &Url) -> bool {
    let start = start();
    let is_short =
        url.scheme() == "https" && url.host_str() == Some("synergie.cc") && url.port().is_none();
    url.origin() == start.origin() || is_short
}

/// `/at-AT/dashboard/…` and `/dashboard/…` are the same page.
fn without_locale(path: &str) -> &str {
    let path = path.trim_start_matches('/');
    let (first, rest) = path.split_once('/').unwrap_or((path, ""));
    if LOCALES.contains(&first) {
        rest
    } else {
        path
    }
}

/// The company whose dashboard an address below synergie.cc shows.
fn company_in(url: &Url) -> Option<&str> {
    let name = url.host_str()?.strip_suffix(COMPANIES)?;
    let is_company = !name.is_empty() && !name.contains('.') && !NO_COMPANY.contains(&name);
    let is_page = without_locale(url.path()).split('/').next() == Some("dashboard");
    (url.scheme() == "https" && url.port().is_none() && is_company && is_page).then_some(name)
}

/// The app shows one site, because its rights, its login and its memory belong
/// to that. The page of a company opens there too, with a word to the dashboard
/// which company is meant; it looks up itself whether the person belongs to it
/// (`LinkedCompany.tsx`). A company's own domain is not ours: that opens in the
/// browser.
pub fn at_home(url: Url) -> Url {
    let Some(company) = company_in(&url) else {
        return url;
    };
    let mut home = start();
    home.set_path(url.path());
    home.set_query(url.query());
    home.query_pairs_mut().append_pair("firma", company);
    home.set_fragment(url.fragment());
    home
}

pub fn target_of(url: &Url) -> Target {
    // A blob counts to the site that made it, but it is no page of it.
    if ["about", "blob"].contains(&url.scheme()) {
        return Target::Part;
    }
    if is_own(url) {
        let first = without_locale(url.path()).split('/').next();
        return match first.unwrap_or_default() {
            "dashboard" | "sign-in" => Target::Page,
            "api" => Target::Part,
            "" => Target::Front,
            _ => Target::Outside,
        };
    }
    let host = url.host_str().unwrap_or_default();
    match url.scheme() {
        "tauri" => Target::Part,
        "http" if host == "tauri.localhost" => Target::Part,
        "https" if CLERK.contains(&host) || FRAMES.contains(&host) => Target::Part,
        // Clerk's test instances, for trying out the app against a local site.
        "https" if cfg!(debug_assertions) && host.ends_with(".accounts.dev") => Target::Part,
        "http" | "https" | "mailto" | "tel" | "sms" => Target::Outside,
        _ => Target::Nowhere,
    }
}

/// Pages that may use the app's commands. Tauri itself only sees the site
/// (`https://www.synergie.cc`), not the path.
pub fn may_use_app(url: &Url) -> bool {
    url.origin() == start().origin() && target_of(url) == Target::Page
}

#[cfg(test)]
mod tests {
    use super::*;

    fn target(url: &str) -> Target {
        target_of(&Url::parse(url).unwrap())
    }

    #[test]
    fn shows_the_dashboard_and_the_sign_in() {
        for path in [
            "at-AT/dashboard",
            "en/dashboard/submits/1?tab=chat",
            "dashboard",
            "sign-in?redirect_url=x",
            "at-AT/sign-in/factor-one",
        ] {
            let url = format!("https://www.synergie.cc/{path}");
            assert_eq!(target(&url), Target::Page, "{url}");
            assert!(may_use_app(&Url::parse(&url).unwrap()), "{url}");
        }
    }

    #[test]
    fn leaves_the_public_site_to_the_browser() {
        for url in [
            "https://www.synergie.cc/at-AT/leistungen",
            "https://www.synergie.cc/at-AT/dashboards",
            "https://www.synergie.cc/app-anmeldung?challenge=x",
            "https://example.com/at-AT/dashboard",
            "https://www.synergie.cc.example.com/at-AT/dashboard",
            "mailto:buero@example.com",
            "tel:+43123",
        ] {
            assert_eq!(target(url), Target::Outside, "{url}");
            assert!(!may_use_app(&Url::parse(url).unwrap()), "{url}");
        }
    }

    #[test]
    fn opens_the_page_of_a_company_at_home() {
        let home = |url: &str| String::from(at_home(Url::parse(url).unwrap()));
        assert_eq!(
            home("https://muster.synergie.cc/at-AT/dashboard/submits/1?tab=chat#ende"),
            "https://www.synergie.cc/at-AT/dashboard/submits/1?tab=chat&firma=muster#ende"
        );
        assert_eq!(
            home("https://muster-bau.synergie.cc/dashboard"),
            "https://www.synergie.cc/dashboard?firma=muster-bau"
        );
        // No company, no page of the dashboard or not ours: stays as it is.
        for url in [
            "https://www.synergie.cc/at-AT/dashboard",
            "https://synergie.cc/at-AT/dashboard",
            "https://clerk.synergie.cc/dashboard",
            "https://a.muster.synergie.cc/at-AT/dashboard",
            "https://muster.synergie.cc/at-AT/f/anfrage",
            "https://muster.synergie.cc:8443/at-AT/dashboard",
            "http://muster.synergie.cc/at-AT/dashboard",
            "https://muster.synergie.cc.example.com/at-AT/dashboard",
            "https://portal.example.com/at-AT/dashboard",
        ] {
            assert_eq!(home(url), url);
        }
    }

    #[test]
    fn other_addresses_of_companies_open_in_the_browser() {
        for url in [
            "https://muster.synergie.cc/at-AT/f/anfrage",
            "https://portal.example.com/at-AT/dashboard/submits/1",
        ] {
            assert_eq!(target(url), Target::Outside, "{url}");
        }
    }

    #[test]
    fn signing_out_leads_to_the_front_page() {
        assert_eq!(target("https://www.synergie.cc/"), Target::Front);
        assert_eq!(target("https://www.synergie.cc/at-AT"), Target::Front);
        assert_eq!(target("https://synergie.cc/en/"), Target::Front);
    }

    #[test]
    fn parts_of_a_page_load_but_get_no_rights() {
        for url in [
            "https://www.synergie.cc/api/dashboard/submits/1/files/2",
            "https://clerk.synergie.cc/v1/client/handshake?x=1",
            "https://challenges.cloudflare.com/turnstile",
            "blob:https://www.synergie.cc/1234",
            "about:blank",
            "tauri://localhost/?ziel=x",
        ] {
            assert_eq!(target(url), Target::Part, "{url}");
            assert!(!may_use_app(&Url::parse(url).unwrap()), "{url}");
        }
    }

    #[test]
    fn opens_nothing_dangerous() {
        for url in [
            "javascript:alert(1)",
            "file:///etc/passwd",
            "intent://x#Intent;end",
            "data:text/html,x",
        ] {
            assert_eq!(target(url), Target::Nowhere, "{url}");
        }
    }

    #[test]
    fn short_name_shows_the_page_but_has_no_rights() {
        let url = Url::parse("https://synergie.cc/at-AT/dashboard").unwrap();
        assert_eq!(target_of(&url), Target::Page);
        assert!(!may_use_app(&url));
    }

    #[test]
    fn start_page_knows_where_to_go_on() {
        let page = Url::parse("https://www.synergie.cc/en/dashboard?a=1&b=2").unwrap();
        let waiting = waiting_for(&page);
        let (_, next) = waiting.query_pairs().next().unwrap();
        assert_eq!(next, page.as_str());
    }

    #[test]
    fn a_failed_step_of_signing_in_leads_back_to_the_page() {
        let behind = |url: &str| wanted_behind(&Url::parse(url).unwrap()).map(String::from);
        let page = "https://www.synergie.cc/at-AT/dashboard/submits/1";
        assert_eq!(behind(page).as_deref(), Some(page));
        let clerk = "https://clerk.synergie.cc/v1/client/handshake?redirect_url=";
        assert_eq!(
            behind(&format!(
                "{clerk}https%3A%2F%2Fwww.synergie.cc%2Fat-AT%2Fdashboard%2Fsubmits%2F1&x=1"
            ))
            .as_deref(),
            Some(page)
        );
        // Never to an address that does not belong into the app.
        for next in ["https%3A%2F%2Fexample.com%2Fat-AT%2Fdashboard", ""] {
            assert_eq!(behind(&format!("{clerk}{next}")), Some(start().into()));
        }
        assert_eq!(behind(waiting_for(&start()).as_str()), None);
        assert_eq!(behind("about:blank"), None);
    }

    #[test]
    fn start_page_knows_about_a_failure() {
        let waiting = waiting_after_failure(&start());
        assert!(waiting.query_pairs().any(|(name, _)| name == "fehler"));
        assert!(waiting
            .query_pairs()
            .any(|(_, next)| next == start().as_str()));
    }
}
