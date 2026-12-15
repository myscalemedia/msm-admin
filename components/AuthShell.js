// The sign-in pages: the studio panel on the left, the form on the right.
export default function AuthShell({ children }) {
  return (
    <main className="auth">
      <section className="auth__art" aria-hidden="true">
        <div className="auth__brand"><img src="/logo.webp" alt="" width="36" height="36" />My Scale Media</div>
        <div>
          <h2>Every message, meeting and client in one place.</h2>
          <p>Email, Instagram, Facebook and website enquiries arrive here, so nothing waits for a reply.</p>
        </div>
        <small style={{ color: "var(--panel-mute)" }}>Private. For the My Scale Media team only.</small>
      </section>
      <section className="auth__form">
        <div className="auth__card">{children}</div>
      </section>
    </main>
  );
}
