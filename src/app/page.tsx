import Link from "next/link";

const features = [
  ["01", "Verified doctor profiles", "Clinic information, qualifications and professional documents reviewed before activation."],
  ["02", "Simple patient booking", "Find a clinic, choose an available appointment and receive a booking reference."],
  ["03", "Live token queue", "Follow the clinic queue and receive a turn alert when the doctor calls your token."],
  ["04", "Transparent payments", "Booking payment records and doctor settlement history are managed through the platform."]
];

export default function Home() {
  return <main className="site">
    <header className="site-nav"><Link href="/" className="site-brand"><span>V</span> VISTRARO</Link><nav><a href="#how-it-works">How it works</a><a href="#features">Platform</a><a href="#doctors">For doctors</a></nav><Link className="site-cta" href="#find-care">Find a clinic <b>↗</b></Link></header>
    <section className="site-hero">
      <div className="hero-copy"><p className="eyebrow">CARE, WITHOUT THE WAITING ROOM GUESSWORK</p><h1>Better clinic visits start with a <em>clear next step.</em></h1><p className="hero-lead">Discover clinics, book appointments and follow your live token queue with Vistraro.</p><div className="hero-actions"><a className="primary-btn" href="#find-care">Find a clinic <span>↗</span></a><a className="secondary-btn" href="#doctors">Doctor workspace</a></div><div className="hero-proof"><span>●</span> Booking and queue updates in one place</div></div>
      <div className="hero-visual"><div className="visual-glow"></div><div className="phone-card"><div className="phone-top"><b>VISTRARO</b><span>● LIVE QUEUE</span></div><p className="phone-label">YOUR CLINIC VISIT</p><h2>Token <strong>#08</strong></h2><div className="queue-track"><i></i><i></i><i></i><i></i></div><p className="queue-caption">You are next after 2 patients</p><div className="phone-divider"></div><div className="phone-detail"><span>Appointment</span><b>Confirmed</b></div><div className="phone-detail"><span>Turn alerts</span><b className="ready">Enabled</b></div><div className="phone-button">View booking details</div></div><div className="floating-note"><span>✓</span><div><b>Booking confirmed</b><small>Your token is ready</small></div></div></div>
    </section>
    <section className="site-stats"><div><b>01</b><span>One booking reference</span></div><div><b>02</b><span>Live queue visibility</span></div><div><b>03</b><span>Turn alerts on supported devices</span></div></section>
    <section className="site-section" id="features"><div className="section-heading"><p className="eyebrow">ONE CONNECTED EXPERIENCE</p><h2>From booking to your turn.</h2><p>Useful information at every step of a clinic visit.</p></div><div className="feature-grid">{features.map(([n,t,d])=><article className="feature-card" key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p></article>)}</div></section>
    <section className="site-band" id="how-it-works"><div><p className="eyebrow">HOW IT WORKS</p><h2>Know where you stand before you arrive.</h2></div><ol><li><b>Choose</b><span>Open a clinic booking link or QR code.</span></li><li><b>Book</b><span>Complete the booking and keep your reference.</span></li><li><b>Follow</b><span>Check your token and enable turn notifications.</span></li></ol></section>
    <section className="site-doctors" id="doctors"><div><p className="eyebrow">FOR DOCTORS & CLINICS</p><h2>A more organised clinic day.</h2><p>Manage appointments, call the next token, review patient queue status and track consultation earnings in the Doctor Workspace.</p><a className="secondary-btn" href="mailto:support@vistraro.com">Contact Vistraro <span>↗</span></a></div><div className="doctor-panel"><div className="panel-head"><span>DOCTOR WORKSPACE</span><b>● LIVE</b></div><p>Today's queue</p><strong>#08</strong><div className="panel-line"></div><div className="panel-foot"><span>Appointments</span><b>Queue desk</b></div></div></section>
    <section className="site-final" id="find-care"><p className="eyebrow">YOUR NEXT VISIT, MADE CLEAR</p><h2>Start with your clinic's Vistraro booking link.</h2><p>Have a clinic QR code or booking URL? Open it to see available appointment options.</p><a className="primary-btn" href="#find-care">Explore Vistraro <span>↗</span></a></section>
    <footer className="site-footer"><Link href="/" className="site-brand"><span>V</span> VISTRARO</Link><span>Clinic booking and queue management</span><a href="mailto:support@vistraro.com">Support</a><small>© {new Date().getFullYear()} Vistraro</small></footer>
  </main>;
}
