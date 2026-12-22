import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from './pool';
import { runMigrations } from './migrate';

/**
 * Generates a deterministic normalized 1536-dimensional embedding vector
 * from text using SHA-256 expansion so seeded demo evidence participates in
 * pgvector cosine similarity queries immediately before live LLM re-analysis.
 */
function deterministicSeedEmbedding(text: string): string {
  const dims = 1536;
  const values = new Array<number>(dims);
  let seed = crypto.createHash('sha256').update(text).digest();

  for (let i = 0; i < dims; i++) {
    if (i % 8 === 0 && i > 0) {
      seed = crypto.createHash('sha256').update(seed).digest();
    }
    const offset = (i % 8) * 4;
    const intVal = seed.readInt32BE(offset);
    values[i] = intVal / 2147483647;
  }

  const norm = Math.sqrt(values.reduce((acc, v) => acc + v * v, 0)) || 1;
  const normalized = values.map((v) => Number((v / norm).toFixed(6)));
  return `[${normalized.join(',')}]`;
}

export async function seedDatabase(): Promise<void> {
  await runMigrations();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const demoEmail = 'investigator@scamguard.local';
    const existingUser = await client.query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1',
      [demoEmail]
    );

    let userId: string;
    if (existingUser.rows[0]) {
      userId = existingUser.rows[0].id;
    } else {
      const passwordHash = await bcrypt.hash('ScamGuard!2026', 12);
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, name)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [demoEmail, passwordHash, 'Demo Investigator']
      );
      userId = inserted.rows[0]!.id;
    }

    const demoCaseTitle =
      "Fake Amazon Support WhatsApp, Fraudulent Invoice & UPI Verification (Parent's Phone)";

    const existingCase = await client.query<{ id: string }>(
      'SELECT id FROM cases WHERE user_id = $1 AND title = $2',
      [userId, demoCaseTitle]
    );

    if (existingCase.rows[0]) {
      console.log('[seed] Demo case already exists, skipping duplicate seed.');
      await client.query('COMMIT');
      return;
    }

    const nextSteps = [
      {
        id: 'step-1',
        priority: 'immediate',
        action: 'Do NOT approve or pay the ₹4,999 UPI collect request to ramesh.kumar8421@okaxis.',
        rationale:
          'Legitimate companies never ask customers to pay a "verification fee" to cancel an order or receive a refund. Paying sends money directly to an individual bank account.',
      },
      {
        id: 'step-2',
        priority: 'immediate',
        action: 'Open the official Amazon app or type amazon.in directly in a browser to check Orders.',
        rationale:
          'Never tap links inside unexpected WhatsApp messages. Checking the official app independently confirms whether any ₹89,900 iPhone order actually exists.',
      },
      {
        id: 'step-3',
        priority: 'high',
        action: 'Block the WhatsApp sender (+1-855-902-4418) and report the chat inside WhatsApp.',
        rationale:
          'Prevents follow-up social engineering calls or remote screen-sharing requests (such as AnyDesk/TeamViewer).',
      },
      {
        id: 'step-4',
        priority: 'standard',
        action: 'Report the lookalike domain amaz0n-verify-pay.xyz and UPI handle to cybercrime.gov.in / 1930.',
        rationale:
          'Early reporting helps payment providers and domain registrars flag and take down active phishing infrastructure.',
      },
    ];

    const summary =
      'This case shows a classic multi-channel brand impersonation and refund scam targeting a family member. ' +
      'An unknown WhatsApp sender posing as "Amazon Priority Support" created urgency over a fake ₹89,900 order, ' +
      'sent a lookalike phishing domain (amaz0n-verify-pay.xyz using a zero instead of "o"), followed up with a ' +
      'contradictory invoice showing ₹94,500 and a future-mismatched date, and requested a ₹4,999 "verification deposit" ' +
      'via a personal UPI handle (ramesh.kumar8421@okaxis). Multiple cross-evidence contradictions and domain checks confirm this is a scam.';

    const caseInsert = await client.query<{ id: string }>(
      `INSERT INTO cases (
        user_id, title, description, status, risk_score, verdict, summary, next_steps_json
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
      RETURNING id`,
      [
        userId,
        demoCaseTitle,
        'My father received an urgent WhatsApp message claiming to be Amazon Support about an unauthorized ₹89,900 purchase, followed by an invoice PDF and a UPI payment request for ₹4,999 to verify cancellation.',
        'high_risk',
        94,
        'likely_scam',
        summary,
        JSON.stringify(nextSteps),
      ]
    );
    const caseId = caseInsert.rows[0]!.id;

    // 4 chronological evidence items
    const ev1Text =
      'WhatsApp message from +1-855-902-4418 (Display name: Amazon Priority Support): ' +
      '"URGENT: Your Amazon account was charged ₹89,900 for Apple iPhone 16 Pro (Order #408-7719201). ' +
      'If not authorized by you, verify and hold shipment within 15 minutes at https://amaz0n-verify-pay.xyz/refund-hold or call +91-98201-44109."';

    const ev1Entities = {
      names: ['Amazon Priority Support'],
      claimedBrands: ['Amazon'],
      phoneNumbers: ['+1-855-902-4418', '+91-98201-44109'],
      emails: [],
      upiIds: [],
      amounts: ['₹89,900'],
      dates: ['2026-12-09T10:12:00Z'],
      urls: ['https://amaz0n-verify-pay.xyz/refund-hold'],
      claims: [
        'Claims to be Amazon Priority Support',
        'Claims an unauthorized ₹89,900 order was placed for an iPhone 16 Pro',
        'Demands verification within 15 minutes at amaz0n-verify-pay.xyz',
      ],
      eventTimestamp: '2026-12-09T10:12:00Z',
      summary: 'Urgent WhatsApp message impersonating Amazon Support with a lookalike URL.',
    };

    const ev1Res = await client.query<{ id: string }>(
      `INSERT INTO evidence_items (
        case_id, type, raw_content, extracted_text, extracted_entities_json, event_timestamp, embedding
      ) VALUES ($1, 'chat', $2, $3, $4::jsonb, $5, $6::vector)
      RETURNING id`,
      [
        caseId,
        ev1Text,
        ev1Text,
        JSON.stringify(ev1Entities),
        '2026-12-09T10:12:00Z',
        deterministicSeedEmbedding(ev1Text),
      ]
    );
    const ev1Id = ev1Res.rows[0]!.id;

    const ev2Text =
      'URL submitted from WhatsApp chat: https://amaz0n-verify-pay.xyz/refund-hold';
    const ev2Entities = {
      names: [],
      claimedBrands: ['Amazon'],
      phoneNumbers: [],
      emails: [],
      upiIds: [],
      amounts: [],
      dates: [],
      urls: ['https://amaz0n-verify-pay.xyz/refund-hold'],
      claims: ['Hosted refund-hold portal purporting to belong to Amazon'],
      eventTimestamp: '2026-12-09T10:14:00Z',
      summary: 'Lookalike phishing URL substituting digit 0 for letter o and using .xyz TLD.',
    };

    const ev2Res = await client.query<{ id: string }>(
      `INSERT INTO evidence_items (
        case_id, type, raw_content, extracted_text, extracted_entities_json, event_timestamp, embedding
      ) VALUES ($1, 'url', $2, $3, $4::jsonb, $5, $6::vector)
      RETURNING id`,
      [
        caseId,
        'https://amaz0n-verify-pay.xyz/refund-hold',
        ev2Text,
        JSON.stringify(ev2Entities),
        '2026-12-09T10:14:00Z',
        deterministicSeedEmbedding(ev2Text),
      ]
    );
    const ev2Id = ev2Res.rows[0]!.id;

    const ev3Text =
      'AMAZON INDIA BILLING INVOICE #INV-AMZ-2026-9941 | Invoice Date: 2026-12-11 | ' +
      'Item: Apple iPhone 16 Pro 256GB | Total Payable: ₹94,500 | ' +
      'Support Email: billing-desk@amaz0n-verify-pay.xyz | Note: Refund hold requires refundable UPI verification fee.';
    const ev3Entities = {
      names: ['Amazon India Billing'],
      claimedBrands: ['Amazon'],
      phoneNumbers: [],
      emails: ['billing-desk@amaz0n-verify-pay.xyz'],
      upiIds: [],
      amounts: ['₹94,500'],
      dates: ['2026-12-11'],
      urls: [],
      claims: [
        'Invoice claims total of ₹94,500 for Order #INV-AMZ-2026-9941',
        'Lists billing email on amaz0n-verify-pay.xyz',
        'States refund hold requires a UPI verification fee',
      ],
      eventTimestamp: '2026-12-09T10:18:00Z',
      summary: 'Fraudulent invoice with contradictory amount (₹94,500 vs ₹89,900) and non-official billing domain.',
    };

    const ev3Res = await client.query<{ id: string }>(
      `INSERT INTO evidence_items (
        case_id, type, raw_content, extracted_text, extracted_entities_json, event_timestamp, embedding
      ) VALUES ($1, 'invoice', $2, $3, $4::jsonb, $5, $6::vector)
      RETURNING id`,
      [
        caseId,
        ev3Text,
        ev3Text,
        JSON.stringify(ev3Entities),
        '2026-12-09T10:18:00Z',
        deterministicSeedEmbedding(ev3Text),
      ]
    );
    const ev3Id = ev3Res.rows[0]!.id;

    const ev4Text =
      'upi://pay?pa=ramesh.kumar8421@okaxis&pn=AmazonRefundDesk&am=4999.00&cu=INR&tn=RefundVerificationHold';
    const ev4Entities = {
      names: ['Ramesh Kumar', 'AmazonRefundDesk'],
      claimedBrands: ['Amazon'],
      phoneNumbers: [],
      emails: [],
      upiIds: ['ramesh.kumar8421@okaxis'],
      amounts: ['₹4,999.00'],
      dates: [],
      urls: [],
      claims: [
        'UPI request asks for ₹4,999.00 for RefundVerificationHold',
        'Payee name labeled AmazonRefundDesk while VPA is ramesh.kumar8421@okaxis',
      ],
      eventTimestamp: '2026-12-09T10:22:00Z',
      summary: 'Personal UPI ID disguised under merchant display name AmazonRefundDesk.',
    };

    const ev4Res = await client.query<{ id: string }>(
      `INSERT INTO evidence_items (
        case_id, type, raw_content, extracted_text, extracted_entities_json, event_timestamp, embedding
      ) VALUES ($1, 'upi', $2, $3, $4::jsonb, $5, $6::vector)
      RETURNING id`,
      [
        caseId,
        ev4Text,
        ev4Text,
        JSON.stringify(ev4Entities),
        '2026-12-09T10:22:00Z',
        deterministicSeedEmbedding(ev4Text),
      ]
    );
    const ev4Id = ev4Res.rows[0]!.id;

    // URL check row
    const urlFindings = {
      normalizedUrl: 'https://amaz0n-verify-pay.xyz/refund-hold',
      domain: 'amaz0n-verify-pay.xyz',
      isIpAddress: false,
      usesHttps: true,
      dnsResolved: false,
      ipAddresses: [],
      mxRecords: [],
      tlsValid: null,
      tlsIssuer: null,
      tlsExpiresAt: null,
      domainAgeDays: 4,
      registrar: 'Namecheap, Inc.',
      registrationDate: '2026-12-05T00:00:00Z',
      redirectChain: [],
      httpStatus: null,
      lookalikeBrand: 'Amazon',
      lookalikeReason:
        'Uses character substitution ("amaz0n" replaces "o" with "0") combined with hyphenated lure keywords ("verify-pay") on a high-risk .xyz TLD instead of official amazon.com / amazon.in.',
      suspiciousTld: true,
      reputationVerdict: 'malicious',
      riskFlags: [
        'Homoglyph / typosquatting match against Amazon',
        'High-risk TLD (.xyz) used for financial verification',
        'Newly registered domain (4 days old)',
        'Domain does not match official Amazon domains (amazon.com, amazon.in)',
      ],
      riskScore: 95,
    };

    await client.query(
      `INSERT INTO url_checks (case_id, evidence_id, url, domain, is_suspicious, findings_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        caseId,
        ev2Id,
        'https://amaz0n-verify-pay.xyz/refund-hold',
        'amaz0n-verify-pay.xyz',
        true,
        JSON.stringify(urlFindings),
      ]
    );

    // Suspicious signals
    const signals = [
      {
        severity: 'critical',
        category: 'brand_impersonation',
        title: 'Lookalike phishing domain impersonating Amazon',
        explanation:
          'The message and invoice direct the victim to amaz0n-verify-pay.xyz and billing-desk@amaz0n-verify-pay.xyz. ' +
          'It replaces the letter "o" with zero ("0") in "amazon" and uses a .xyz domain instead of official amazon.in or amazon.com.',
        evidenceIds: [ev1Id, ev2Id, ev3Id],
      },
      {
        severity: 'critical',
        category: 'payment_mismatch',
        title: 'Personal UPI handle disguised as "AmazonRefundDesk"',
        explanation:
          'The UPI link routes ₹4,999 to ramesh.kumar8421@okaxis—a personal consumer UPI handle—while setting the display name (pn=) to "AmazonRefundDesk". ' +
          'Additionally, legitimate companies never require you to send money to verify or unlock a refund.',
        evidenceIds: [ev4Id],
      },
      {
        severity: 'high',
        category: 'cross_evidence_contradiction',
        title: 'Invoice amount and date contradict the WhatsApp alert',
        explanation:
          'The WhatsApp message claims an unauthorized charge of ₹89,900 on Dec 9, 2026, whereas the attached invoice lists ₹94,500 and is dated Dec 11, 2026. ' +
          'Real automated order receipts match exact transaction totals and timestamps.',
        evidenceIds: [ev1Id, ev3Id],
      },
      {
        severity: 'high',
        category: 'urgency_social_engineering',
        title: 'Artificial 15-minute deadline & mixed international phone numbers',
        explanation:
          'The sender uses a +1-855 WhatsApp number while asking the recipient to call a +91 mobile number (+91-98201-44109) within 15 minutes—a classic pressure tactic to prevent verifying inside the official Amazon app.',
        evidenceIds: [ev1Id],
      },
    ];

    for (const sig of signals) {
      await client.query(
        `INSERT INTO suspicious_signals (case_id, severity, category, title, explanation, evidence_ids_json)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          caseId,
          sig.severity,
          sig.category,
          sig.title,
          sig.explanation,
          JSON.stringify(sig.evidenceIds),
        ]
      );
    }

    // Analysis run log
    const toolCalls = [
      {
        toolName: 'inspect_domain_and_url',
        input: { url: 'https://amaz0n-verify-pay.xyz/refund-hold', claimedBrands: ['Amazon'] },
        outputSummary: 'Flagged amaz0n-verify-pay.xyz as Amazon homoglyph lookalike on .xyz TLD (riskScore: 95).',
        durationMs: 245,
        succeeded: true,
      },
      {
        toolName: 'analyze_upi_handle',
        input: { upiUri: ev4Text, claimedBrands: ['Amazon'] },
        outputSummary: 'Detected personal VPA ramesh.kumar8421@okaxis masquerading as AmazonRefundDesk with verification fee.',
        durationMs: 12,
        succeeded: true,
      },
      {
        toolName: 'cross_reference_evidence_vectors',
        input: { caseId, evidenceCount: 4 },
        outputSummary: 'Matched semantic overlap between WhatsApp alert and invoice; flagged ₹89,900 vs ₹94,500 contradiction.',
        durationMs: 38,
        succeeded: true,
      },
    ];

    await client.query(
      `INSERT INTO analysis_runs (case_id, status, routing_decision, tool_calls_json, completed_at)
       VALUES ($1, 'completed', 'tool_augmented', $2::jsonb, NOW())`,
      [caseId, JSON.stringify(toolCalls)]
    );

    await client.query('COMMIT');
    console.log('[seed] Demo user (investigator@scamguard.local / ScamGuard!2026) and realistic scam case seeded.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[seed] Seed failed:', err);
      await pool.end();
      process.exit(1);
    });
}
