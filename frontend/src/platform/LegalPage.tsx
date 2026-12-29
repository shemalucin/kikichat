import { ArrowLeft, ShieldCheck, FileText } from 'lucide-react'
import { go } from './route'

type LegalPageProps = { kind: 'terms' | 'privacy' }

const terms = [
  ['1. Who may use KikiChat', 'You must meet the minimum age required by KikiChat and the laws where you live. If you are under the age of majority, you may use the service only where permitted and with any consent required by law.'],
  ['2. Your account', 'Keep your sign-in details secure, provide accurate account information, and tell us promptly if you believe someone has accessed your account without permission. You are responsible for activity performed through your account, except where applicable law says otherwise.'],
  ['3. Your content', 'You retain ownership of content you create. You give KikiChat permission to host, store, process, display and distribute that content only as needed to operate the features you choose, such as profiles, posts, stories and messages. You must have the rights and permissions needed to upload or share content.'],
  ['4. Prohibited conduct', 'Do not use KikiChat for harassment, threats, hate, impersonation, scams, spam, unlawful activity, non-consensual intimate content, exploitation, or content that infringes another person’s rights. Do not attempt to bypass security, scrape private information, or disrupt the service.'],
  ['5. Reports, blocks and moderation', 'You can report content and block accounts using the controls provided in the service. KikiChat may review reports, restrict distribution, remove content, suspend accounts or take other proportionate action where the rules or law are breached.'],
  ['6. Messages and privacy', 'Use care when sharing personal or confidential information. Privacy settings and blocking tools help control interactions, but no online service can guarantee absolute security or confidentiality.'],
  ['7. Availability and changes', 'We may update, suspend or discontinue features for maintenance, safety, legal or operational reasons. We will make reasonable efforts to communicate material changes where required by law.'],
  ['8. Disclaimers and liability', 'KikiChat is provided subject to applicable law. Nothing in these terms excludes rights or liabilities that cannot legally be excluded. To the extent permitted by law, we are not responsible for indirect losses arising from use of the service.'],
  ['9. Contact and governing law', 'Service operator: [Enter the legal name of the operator]. Contact: [Enter a monitored support email]. Governing law and dispute venue: [Confirm the applicable country and venue with qualified legal advice].'],
]

const privacy = [
  ['1. Information we process', 'Depending on how you use KikiChat, this may include account details such as your name, username, email address and date-of-birth information; profile details and avatar; posts, stories, comments, messages and uploaded media; follows, likes, reactions, reports and other interactions; and technical, diagnostic, security and usage information.'],
  ['2. Why we use it', 'We use information to create and secure accounts, provide feeds and messaging, store and deliver content, operate notifications and social features, prevent abuse, respond to reports, troubleshoot problems, and maintain and improve the service.'],
  ['3. Public and private information', 'Profiles, posts and other content may be visible according to the feature and privacy settings you choose. Direct messages are intended for the conversation participants, subject to security, abuse-prevention, legal and operational requirements. Check the audience before publishing.'],
  ['4. Service providers', 'We use infrastructure and service providers to operate KikiChat, which may include hosting, database, storage, authentication, email delivery and monitoring providers. They process information on our behalf under their applicable terms and safeguards.'],
  ['5. Retention', 'We keep information for as long as needed to provide the service, meet legal obligations, resolve disputes, enforce our rules and protect users. Exact retention periods depend on the type of information and operational or legal requirements.'],
  ['6. Your choices and rights', 'You can update some profile and privacy settings in the app. Depending on applicable law, you may have rights to access, correct, export, restrict or delete personal information. You may also request account deletion using the account controls or the contact details below.'],
  ['7. Security and international processing', 'We use technical and organizational safeguards designed to protect information. No internet transmission or storage system is completely secure. Information may be processed in countries where our service providers operate, subject to applicable legal safeguards.'],
  ['8. Children', 'KikiChat is not intended for children below the minimum age required by applicable law. If you believe a child has provided personal information in violation of these requirements, contact us so we can review it.'],
  ['9. Contact and policy details', 'Data controller / operator: [Enter the legal name of the operator]. Privacy contact: [Enter a monitored privacy email]. Applicable jurisdiction: [Confirm the country and any required regulator details]. This draft must be completed with the operator’s actual details and reviewed for the laws that apply before public launch.'],
]

export function LegalPage({ kind }: LegalPageProps) {
  const isTerms = kind === 'terms'
  const sections = isTerms ? terms : privacy
  return <main className="page" style={{ width: 'min(900px, 100%)', margin: '0 auto', padding: '24px 18px 72px' }}>
    <button className="secondary-button" onClick={() => go('settings', 'Legal & about')}><ArrowLeft size={17}/> Back to settings</button>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '28px 0 10px' }}>
      {isTerms ? <FileText size={28}/> : <ShieldCheck size={28}/>}
      <div>
        <p className="muted" style={{ margin: 0 }}>KikiChat · Legal &amp; about</p>
        <h1 style={{ margin: '4px 0', fontSize: 'clamp(26px,4vw,36px)' }}>{isTerms ? 'Terms of Service' : 'Privacy Policy'}</h1>
      </div>
    </div>
    <p className="muted">Draft for review · Last updated: 29 December 2026</p>
    <div style={{ border: '1px solid #8a5b27', background: 'rgba(138,91,39,.12)', padding: 14, borderRadius: 12, margin: '20px 0' }}>
      <strong>Important: this is a draft.</strong>
      <p style={{ margin: '6px 0 0' }}>The operator name, contact email and governing jurisdiction are still placeholders. Complete these details and obtain appropriate legal review before relying on this document as KikiChat’s final public policy.</p>
    </div>
    <div style={{ display: 'grid', gap: 22 }}>
      {sections.map(([heading, body]) => <section key={heading}>
        <h2 style={{ fontSize: 18, margin: '0 0 8px' }}>{heading}</h2>
        <p style={{ lineHeight: 1.75, margin: 0, color: 'var(--text-secondary, #b8b8b8)' }}>{body}</p>
      </section>)}
    </div>
  </main>
}
