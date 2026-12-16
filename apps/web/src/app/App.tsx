import { useEffect } from "react";
import { getProductName } from "../app-config";
import { CapabilityCard } from "../components/CapabilityCard";
import { PlaygroundWorkspace } from "../features/playground/PlaygroundWorkspace";

const productName = getProductName(import.meta.env.VITE_APP_NAME);
const intro =
  "Make software artifact trust decisions explainable. Connect build provenance, SBOMs and verification results around one exact artifact.";
const capabilities = [
  {
    number: "01",
    title: "Artifact identity",
    description: "Start with an exact artifact and its cryptographic digest.",
  },
  {
    number: "02",
    title: "Evidence relationships",
    description: "Connect SBOMs, build provenance and signature evidence.",
  },
  {
    number: "03",
    title: "Explainable policy",
    description: "Understand what passed, failed, is missing or remains unknown.",
  },
];

export default function App() {
  useEffect(() => {
    document.title = productName;
  }, []);

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <nav className="topbar" aria-label="Main navigation">
        <a className="wordmark" href="./" aria-label={`${productName} home`}>
          <span className="mark" aria-hidden="true">
            S
          </span>
          <span>{productName}</span>
        </a>
        <span className="status">
          <span className="status-dot" aria-hidden="true" />
          Local-first by design
        </span>
      </nav>
      <main id="main-content" tabIndex={-1}>
        <section className="hero" aria-labelledby="page-title">
          <p className="eyebrow">SOFTWARE SUPPLY CHAIN · EVIDENCE ANALYSIS</p>
          <h1 id="page-title">
            Trust the evidence.
            <br />
            <span>Understand the gaps.</span>
          </h1>
          <p className="intro">{intro}</p>
          <div className="hero-actions">
            <a className="primary-link" href="#playground-title">
              Open the playground <span aria-hidden="true">↗</span>
            </a>
            <span className="version">MVP foundation · v0.1.0</span>
          </div>
        </section>
        <section className="capabilities" aria-labelledby="capabilities-title">
          <div className="section-heading">
            <p className="eyebrow">THE ANALYSIS MODEL</p>
            <h2 id="capabilities-title">One artifact. Connected evidence.</h2>
          </div>
          <div className="cards">
            {capabilities.map((item) => (
              <CapabilityCard key={item.number} {...item} />
            ))}
          </div>
        </section>
        <PlaygroundWorkspace />
      </main>
      <footer>
        <span>{productName}</span>
        <span>Understand the evidence behind a software artifact.</span>
      </footer>
    </div>
  );
}
