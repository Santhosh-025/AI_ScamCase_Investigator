import PDFDocument from 'pdfkit';
import type { CaseDetailDTO } from '@scamcase/shared';

export function exportCaseAsMarkdown(detail: CaseDetailDTO): string {
  const lines: string[] = [];

  lines.push(`# AI Scam Case Investigation Report`);
  lines.push('');
  lines.push(`**Case Title:** ${detail.title}`);
  lines.push(`**Case ID:** \`${detail.id}\``);
  lines.push(`**Status:** ${detail.status.toUpperCase()}`);
  lines.push(`**Verdict:** ${detail.verdict.toUpperCase()}`);
  lines.push(`**Risk Score:** ${detail.riskScore ?? 'Pending'}/100`);
  lines.push(`**Generated At:** ${new Date().toISOString()}`);
  lines.push('');

  if (detail.description) {
    lines.push(`## Case Context`);
    lines.push(detail.description);
    lines.push('');
  }

  lines.push(`## Executive Summary`);
  lines.push(detail.summary ?? 'Investigation has not been run yet.');
  lines.push('');

  lines.push(`## Recommended Next Verification Steps`);
  if (detail.nextSteps.length === 0) {
    lines.push('_No verification steps generated yet._');
  } else {
    for (const [idx, step] of detail.nextSteps.entries()) {
      lines.push(`${idx + 1}. **[${step.priority.toUpperCase()}] ${step.action}**`);
      lines.push(`   - _Why:_ ${step.rationale}`);
    }
  }
  lines.push('');

  lines.push(`## Suspicious Signals & Contradictions (${detail.suspiciousSignals.length})`);
  if (detail.suspiciousSignals.length === 0) {
    lines.push('_No suspicious signals recorded._');
  } else {
    for (const sig of detail.suspiciousSignals) {
      lines.push(`### [${sig.severity.toUpperCase()}] ${sig.title}`);
      lines.push(`- **Category:** ${sig.category}`);
      lines.push(`- **Why it is suspicious:** ${sig.explanation}`);
      lines.push(`- **Linked Evidence IDs:** ${sig.evidenceIds.join(', ') || 'N/A'}`);
      lines.push('');
    }
  }

  lines.push(`## URL & Domain Verification Checks (${detail.urlChecks.length})`);
  if (detail.urlChecks.length === 0) {
    lines.push('_No URLs inspected._');
  } else {
    for (const chk of detail.urlChecks) {
      lines.push(`### ${chk.domain} (${chk.isSuspicious ? 'SUSPICIOUS' : 'CLEAN'})`);
      lines.push(`- **URL:** ${chk.url}`);
      lines.push(`- **Verdict:** ${chk.findings.reputationVerdict} (Risk Score: ${chk.findings.riskScore}/100)`);
      if (chk.findings.lookalikeBrand) {
        lines.push(`- **Brand Lookalike:** ${chk.findings.lookalikeBrand} — ${chk.findings.lookalikeReason ?? ''}`);
      }
      if (chk.findings.riskFlags.length > 0) {
        lines.push(`- **Flags:** ${chk.findings.riskFlags.join('; ')}`);
      }
      lines.push('');
    }
  }

  lines.push(`## Chronological Evidence Timeline (${detail.evidenceItems.length})`);
  for (const [idx, ev] of detail.evidenceItems.entries()) {
    const ts = ev.eventTimestamp ?? ev.createdAt;
    lines.push(`### ${idx + 1}. [${ev.type.toUpperCase()}] — ${ts}`);
    lines.push(`- **Evidence ID:** \`${ev.id}\``);
    if (ev.extractedText ?? ev.rawContent) {
      lines.push(`- **Content:** ${(ev.extractedText ?? ev.rawContent ?? '').replace(/\n+/g, ' ')}`);
    }
    const ent = ev.extractedEntities;
    if (ent.claimedBrands.length) lines.push(`- **Claimed Brands:** ${ent.claimedBrands.join(', ')}`);
    if (ent.urls.length) lines.push(`- **URLs:** ${ent.urls.join(', ')}`);
    if (ent.upiIds.length) lines.push(`- **UPI IDs:** ${ent.upiIds.join(', ')}`);
    if (ent.amounts.length) lines.push(`- **Amounts:** ${ent.amounts.join(', ')}`);
    lines.push('');
  }

  return lines.join('\n');
}

export async function exportCaseAsPdfBuffer(detail: CaseDetailDTO): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fontSize(20).fillColor('#0f172a').text('AI Scam Case Investigation Report');
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor('#475569')
      .text(`Case ID: ${detail.id}   |   Generated: ${new Date().toISOString()}`);
    doc.moveDown(0.8);

    // Case Metadata Box
    doc.fontSize(14).fillColor('#0f172a').text(detail.title);
    doc.moveDown(0.3);
    doc
      .fontSize(11)
      .fillColor(detail.verdict === 'likely_scam' ? '#b91c1c' : '#0f172a')
      .text(
        `Verdict: ${detail.verdict.toUpperCase()}   |   Risk Score: ${
          detail.riskScore ?? 'Pending'
        }/100   |   Status: ${detail.status.toUpperCase()}`
      );
    doc.moveDown(0.8);

    // Executive Summary
    doc.fontSize(13).fillColor('#0f172a').text('Executive Summary');
    doc.moveDown(0.2);
    doc
      .fontSize(10.5)
      .fillColor('#1e293b')
      .text(detail.summary ?? 'Investigation has not been run yet.');
    doc.moveDown(0.8);

    // Next Verification Steps
    doc.fontSize(13).fillColor('#0f172a').text('Recommended Next Verification Steps');
    doc.moveDown(0.2);
    if (detail.nextSteps.length === 0) {
      doc.fontSize(10).fillColor('#64748b').text('No verification steps generated yet.');
    } else {
      for (const [idx, step] of detail.nextSteps.entries()) {
        doc
          .fontSize(10.5)
          .fillColor('#0f172a')
          .text(`${idx + 1}. [${step.priority.toUpperCase()}] ${step.action}`);
        doc.fontSize(9.5).fillColor('#475569').text(`   Why: ${step.rationale}`);
        doc.moveDown(0.3);
      }
    }
    doc.moveDown(0.6);

    // Suspicious Signals
    doc
      .fontSize(13)
      .fillColor('#0f172a')
      .text(`Suspicious Signals & Contradictions (${detail.suspiciousSignals.length})`);
    doc.moveDown(0.2);
    if (detail.suspiciousSignals.length === 0) {
      doc.fontSize(10).fillColor('#64748b').text('No suspicious signals recorded.');
    } else {
      for (const sig of detail.suspiciousSignals) {
        doc
          .fontSize(10.5)
          .fillColor('#991b1b')
          .text(`[${sig.severity.toUpperCase()}] ${sig.title}`);
        doc.fontSize(9.5).fillColor('#1e293b').text(sig.explanation);
        doc.moveDown(0.4);
      }
    }
    doc.moveDown(0.6);

    // URL Checks
    doc
      .fontSize(13)
      .fillColor('#0f172a')
      .text(`URL & Domain Verification Checks (${detail.urlChecks.length})`);
    doc.moveDown(0.2);
    if (detail.urlChecks.length === 0) {
      doc.fontSize(10).fillColor('#64748b').text('No URLs inspected.');
    } else {
      for (const chk of detail.urlChecks) {
        doc
          .fontSize(10.5)
          .fillColor(chk.isSuspicious ? '#b91c1c' : '#15803d')
          .text(
            `${chk.domain} — ${chk.findings.reputationVerdict.toUpperCase()} (${chk.findings.riskScore}/100)`
          );
        doc.fontSize(9.5).fillColor('#334155').text(`URL: ${chk.url}`);
        if (chk.findings.riskFlags.length > 0) {
          doc
            .fontSize(9.5)
            .fillColor('#475569')
            .text(`Flags: ${chk.findings.riskFlags.join(' | ')}`);
        }
        doc.moveDown(0.35);
      }
    }
    doc.moveDown(0.6);

    // Chronological Timeline
    doc
      .fontSize(13)
      .fillColor('#0f172a')
      .text(`Chronological Evidence Timeline (${detail.evidenceItems.length})`);
    doc.moveDown(0.2);
    for (const [idx, ev] of detail.evidenceItems.entries()) {
      const ts = ev.eventTimestamp ?? ev.createdAt;
      doc
        .fontSize(10.5)
        .fillColor('#0f172a')
        .text(`${idx + 1}. [${ev.type.toUpperCase()}] ${ts}`);
      const content = (ev.extractedText ?? ev.rawContent ?? '').slice(0, 500);
      if (content) {
        doc.fontSize(9.5).fillColor('#334155').text(content);
      }
      doc.moveDown(0.35);
    }

    doc.end();
  });
}
