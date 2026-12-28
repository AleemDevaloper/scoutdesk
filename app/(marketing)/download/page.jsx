import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import SectionHead from '../../../components/SectionHead';
import CtaBand from '../../../components/CtaBand';
import { CopyButton } from '../../../components/ui';
import { Icon } from '../../../components/icons';
import { getLatestPublicRelease } from '../../../lib/release';
import { RELEASE_NOTES } from '../../../lib/content';

// Live servers read the latest approved release per request (the release lookup uses a
// `no-store` fetch, which keeps this page dynamic). The static export (GitHub Pages) uses a
// cached fetch and bakes the release metadata at build time.

export const metadata = {
  title: 'Download Scoutdesk for Windows — Size, checksum, release notes and install guide',
  description: 'Download the latest approved Scoutdesk Setup for Windows 10 and 11 (64-bit). Verify the exact file size and SHA-256 checksum, read the release notes and follow the install and activation steps.',
};

const REQUIREMENTS = [
  { icon: 'monitor', title: 'Windows 10 or 11', text: '64-bit desktop edition. Windows Server and ARM devices are not supported.' },
  { icon: 'hardDrive', title: 'Disk space', text: 'Room for the app, your local SQLite workspace and local backups.' },
  { icon: 'globe', title: 'Internet for connected features', text: 'Needed for WhatsApp Web, the AI gateway and licence validation. Local records stay readable offline within your signed lease.' },
  { icon: 'user', title: 'An active desktop session', text: 'Sleep or sign-out pauses background monitoring. Scoutdesk runs in the tray while you are signed in.' },
];

export default async function DownloadPage() {
  const { release, live, reason } = await getLatestPublicRelease('stable');
  const filename = release.filename;
  const hashCmd = `Get-FileHash .\\${filename} -Algorithm SHA256`;
  const signedLabel = release.signed ? 'Publisher-signed' : release.signatureStatus === 'invalid' ? 'Signature invalid' : 'Not signed';

  const installSteps = [
    { step: '01', title: 'Verify the file first', text: 'Compare the SHA-256 of the setup file with the checksum on this page. If they differ, delete the file and download again.' },
    { step: '02', title: 'Run the installer', text: release.signed ? `Open ${filename}. The installer carries a valid Authenticode publisher signature recorded by Scoutdesk.` : `Open ${filename}. This build has no verified Authenticode signature yet, so SmartScreen may show an “unknown publisher” warning — confirm the hash matches before running it.` },
    { step: '03', title: 'Activate Scoutdesk', text: 'On first launch the activation wizard opens. Sign in, enter a licence key, or start a guided demo. A signed lease is stored on this PC with Windows DPAPI.' },
    { step: '04', title: 'Open your local workspace', text: 'Once activated, Scoutdesk opens your existing workspace. Leads, conversations, notes and settings stay on this PC and are never uploaded by licence validation.' },
  ];

  return (
    <>
      <PageHero
        eyebrow="Download · Windows x64"
        title={<>Scoutdesk {release.version} for <em>Windows.</em></>}
        lead="One installer, everything in the desktop workspace. Verify the checksum, run setup, activate your licence, and keep your sales records on your own PC."
        tone="download"
      >
        <a href={release.downloadHref} className="btn btn-primary btn-lg" download><Icon name="download" size={18} /> Download {filename}</a>
        <a href="#verify" className="btn btn-secondary btn-lg">Verify the checksum</a>
      </PageHero>

      <section className="section download-main">
        <div className="container download-grid">
          <Reveal>
            <div className="download-card">
              <div className="download-card-head">
                <span className="icon-tile indigo"><Icon name="monitor" size={25} /></span>
                <div><span className="eyebrow">{live ? (release.channel === 'beta' ? 'Latest approved beta build' : 'Latest approved stable build') : 'Bundled build'}</span><h2>Scoutdesk {release.version}</h2></div>
                <span className="pill pill-indigo">{release.channelLabel || 'Windows x64'}</span>
              </div>
              <p className="download-desc">{release.title || 'The complete local-first sales workspace'}. Leads, local CRM, WhatsApp inbox, business training, AI assistant, campaigns, team access and local backups.</p>
              <dl className="download-facts">
                <div><dt>Version</dt><dd>{release.version}{release.channel === 'beta' ? ' (beta)' : ''}</dd></div>
                <div><dt>File name</dt><dd><code>{filename}</code></dd></div>
                <div><dt>File size</dt><dd>{release.sizeLabel} <span>({Number(release.sizeBytes || 0).toLocaleString('en-US')} bytes)</span></dd></div>
                <div><dt>Release date</dt><dd>{release.releaseDate || 'Rolling build — date not published for the bundled installer'}</dd></div>
                <div><dt>Platform</dt><dd>Windows 10 / 11 · 64-bit</dd></div>
                <div><dt>Code signing</dt><dd><span className={`pill ${release.signed ? 'pill-green' : 'pill-amber'}`}>{signedLabel}</span></dd></div>
                {release.mandatory ? <div><dt>Update policy</dt><dd><span className="pill pill-red">Mandatory update</span></dd></div> : null}
                {release.minimumVersion ? <div><dt>Minimum supported version</dt><dd>{release.minimumVersion}</dd></div> : null}
              </dl>
              <div className="download-actions">
                <a href={release.downloadHref} className="btn btn-primary btn-lg btn-block" download><Icon name="download" size={18} /> Download installer</a>
                <Link href="/portal?mode=register" className="btn btn-secondary btn-lg btn-block">Create an account for a licence <Icon name="arrow" size={17} /></Link>
              </div>
              {!live ? (
                <div className="notice notice-warn">
                  <Icon name="alert" size={18} />
                  <div><b>Bundled installer fallback.</b> No approved release is available from the release service right now{reason === 'api_unavailable' ? ' (the API could not be reached)' : ''}, so this page is offering Scoutdesk {release.version}, the installer bundled with the website. {release.signed ? '' : 'This build is not yet code-signed, so SmartScreen may warn you — always check the SHA-256 below before running it.'}</div>
                </div>
              ) : !release.signed ? (
                <div className="notice notice-warn">
                  <Icon name="alert" size={18} />
                  <div><b>Unsigned installer notice.</b> This approved build does not carry a verified Authenticode signature, so SmartScreen may warn you. Always check the SHA-256 below matches before running the file.</div>
                </div>
              ) : null}
            </div>
          </Reveal>

          <Reveal delay={100} className="download-side">
            <div className="checksum-card" id="verify">
              <div className="checksum-head"><span className="icon-tile teal"><Icon name="shield" size={21} /></span><div><h3>SHA-256 checksum</h3><p>Compare this value with your downloaded file.</p></div></div>
              <div className="checksum-block"><code>{release.sha256}</code><CopyButton value={release.sha256} label="Copy SHA-256" /></div>
              <div className="checksum-verify">
                <span className="mini-label">Verify in PowerShell</span>
                <div className="code-line"><code>{hashCmd}</code><CopyButton value={hashCmd} label="Copy" compact /></div>
                <p>The output is <code>Hash</code>. It must match the 64-character checksum above exactly (ignoring upper/lower case).</p>
              </div>
            </div>
            <div className="download-side-card">
              <h3><Icon name="shield" size={19} /> What the checksum proves</h3>
              <p>A matching hash confirms the bytes match the published {release.version} build. It is not a substitute for code signing: an unsigned installer cannot prove who built it. Download only from this official site or the signed-in customer portal.</p>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section section-tint">
        <div className="container">
          <SectionHead
            eyebrow={release.releaseNotes.length ? `What's new in ${release.version}` : `Release notes · ${release.version}`}
            title={live ? <>{release.title || `Scoutdesk ${release.version}`}</> : <>Always-on inbox, rules and <em>voice notes.</em></>}
            lead={live ? 'Notes published by the Scoutdesk team for this approved release.' : 'Highlights from the bundled desktop release. Read the details carefully — these features have deliberate limits.'}
          />
          {release.releaseNotes.length ? (
            <div className="release-notes-grid">
              {release.releaseNotes.map((line, index) => (
                <Reveal key={`${index}-${line.slice(0, 24)}`} className="release-note" delay={(index % 3) * 60}>
                  <span className="release-num">{String(index + 1).padStart(2, '0')}</span>
                  <p>{line}</p>
                </Reveal>
              ))}
            </div>
          ) : live ? (
            <div className="notice notice-info"><Icon name="info" size={18} /><div>No detailed release notes were published for this build. The checksum and signature status above were verified by the Scoutdesk release service at upload time.</div></div>
          ) : (
            <div className="release-notes-grid">
              {RELEASE_NOTES.items.map(([title, text], index) => (
                <Reveal key={title} className="release-note" delay={(index % 3) * 60}>
                  <span className="release-num">0{index + 1}</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </Reveal>
              ))}
            </div>
          )}
          <p className="table-footnote"><Icon name="info" size={15} /> Desktop business data (leads, WhatsApp conversations, notes, bookings, sales and AI history) stays only in your local SQLite workspace. Cloud services store account, licence, device and usage metadata.</p>
        </div>
      </section>

      <section className="section">
        <div className="container install-grid">
          <div>
            <span className="eyebrow">Install &amp; activation guide</span>
            <h2>From download to first <em>workspace.</em></h2>
            <div className="install-steps">
              {installSteps.map((step) => (
                <Reveal key={step.step} className="install-step">
                  <span className="install-step-num">{step.step}</span>
                  <div><h3>{step.title}</h3><p>{step.text}</p></div>
                </Reveal>
              ))}
            </div>
          </div>
          <Reveal delay={120}>
            <div className="requirements-card">
              <h3><Icon name="cpu" size={20} /> System requirements</h3>
              <ul>
                {REQUIREMENTS.map((item) => (
                  <li key={item.title}><span className="req-icon"><Icon name={item.icon} size={18} /></span><div><b>{item.title}</b><p>{item.text}</p></div></li>
                ))}
              </ul>
              <div className="requirements-note"><Icon name="wifiOff" size={17} /><p>Scoutdesk is a desktop app, not a browser tab. Closing the window with X keeps it in the tray while monitoring is active; quitting from the tray stops the worker. Setup keeps your workspace data across upgrades and uninstalls.</p></div>
            </div>
          </Reveal>
        </div>
      </section>

      <CtaBand
        eyebrow="After you install"
        title="Activate your workspace with a licence or guided demo."
        text="Create and verify your account, then subscribe, request a demo, or activate with the licence key in your portal."
        primary={{ href: '/portal?mode=register', label: 'Create an account' }}
        secondary={{ href: '/docs', label: 'Read the activation guide' }}
      />
    </>
  );
}
