"use client";
// The frame around every signed-in page: sidebar (collapsible, a drawer on phones), top bar, live updates.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./Icon";
import Bell from "./Bell";
import ThemeToggle from "./ThemeToggle";
import UserMenu from "./UserMenu";
import Live from "./Live";

const NAV = [
  [null, [["/", "Overview", "overview"], ["/inbox", "Unified Inbox", "inbox", "all"]]],
  ["Channels", [["/inbox/email", "Email", "mail", "gmail"], ["/inbox/instagram", "Instagram Messages", "instagram", "instagram"], ["/inbox/facebook", "Facebook Messages", "facebook", "facebook"], ["/inquiries", "Website Inquiries", "form", "inquiries"]]],
  ["Work", [["/meetings", "Meetings & Calendar", "calendar", "meetings"], ["/clients", "Clients / CRM", "users"], ["/analytics", "Analytics", "chart"]]],
  ["Setup", [["/integrations", "Integrations", "plug"], ["/settings", "Settings", "settings"]]],
];
const TITLES = [["/inbox/email", "Email"], ["/inbox/instagram", "Instagram Messages"], ["/inbox/facebook", "Facebook Messages"], ["/inbox/website", "Website messages"], ["/inbox", "Unified Inbox"], ["/inquiries", "Website Inquiries"], ["/meetings", "Meetings & Calendar"], ["/clients", "Clients"], ["/analytics", "Analytics"], ["/integrations", "Integrations"], ["/settings", "Settings"], ["/notifications", "Notifications"]];
const titleFor = (p) => (p === "/" ? "Overview" : (TITLES.find(([k]) => p === k || p.startsWith(k + "/")) || [, "My Scale Media"])[1]);
const isCurrent = (href, p) => (href === "/" || href === "/inbox" ? p === href : p === href || p.startsWith(href + "/"));

export default function Shell({ collapsed: initial, counts, user, alerts, unreadAlerts, live, children }) {
  const [collapsed, setCollapsed] = useState(initial);
  const [navOpen, setNavOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setNavOpen(false), [pathname]);
  useEffect(() => {
    if (!navOpen) return;
    const k = (e) => e.key === "Escape" && setNavOpen(false);
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [navOpen]);
  const toggle = () => {
    const v = !collapsed;
    setCollapsed(v);
    document.cookie = `msm_sb=${v ? 1 : 0}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <div className="shell" data-collapsed={collapsed ? 1 : 0} data-nav={navOpen ? "open" : ""}>
      <aside className="sidebar" aria-label="Main">
        <Link href="/" className="sidebar__brand" title="My Scale Media">
          <img src="/logo.webp" alt="" width="34" height="34" />
          <span><b>My Scale Media</b><small>Admin</small></span>
        </Link>
        <nav>
          {NAV.map(([group, items]) => (
            <div key={group || "top"}>
              {group ? <div className="nav__group">{group}</div> : null}
              {items.map(([href, label, icon, countKey]) => {
                const n = countKey ? counts[countKey] || 0 : 0;
                return (
                  <Link key={href} href={href} className="nav__item" aria-current={isCurrent(href, pathname) ? "page" : undefined} title={collapsed ? label : undefined}>
                    <Icon name={icon} /><span className="nav__label">{label}</span>
                    {n > 0 ? <span className="nav__count" aria-label={`${n} new`}>{n > 99 ? "99+" : n}</span> : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar__foot">
          <button type="button" className="collapse-btn" onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-pressed={collapsed}>
            <Icon name="chevLeft" /><span>Collapse</span>
          </button>
        </div>
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />
      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn topbar__menu" onClick={() => setNavOpen(true)} aria-label="Open menu"><Icon name="menu" /></button>
          <h1>{titleFor(pathname)}</h1>
          <div className="grow" />
          <ThemeToggle />
          <Bell items={alerts} unread={unreadAlerts} />
          <UserMenu user={user} />
        </header>
        {children}
      </div>
      <Live url={live.url} anonKey={live.key} />
    </div>
  );
}
