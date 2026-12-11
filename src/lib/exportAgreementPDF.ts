/**
 * ARMS — Official A4 Hardcopy Signable Tenancy Agreement PDF/Print Generator
 * Produces print-ready, advocacy-grade A4 PDF documents (Blank Signable Hardcopy
 * OR Tenant-Prefilled Signable Hardcopy) with Landlord signature, Tenant ID/Signature/Date
 * fields, Witness blocks, and Organization Profile header from arms_settings.
 */

import type { OrgProfileMeta } from './exportTenantsExcel';

export interface PrintableAgreementTemplate {
    title: string;
    content: string;
    admin_name?: string;
    admin_title?: string;
    admin_signature_url?: string | null;
    version?: string;
}

export interface PrintableAgreementTenantData {
    agreementId?: number;
    tenantId?: number;
    tenantName?: string;
    idNumber?: string;
    phone?: string;
    unitName?: string;
    locationName?: string;
    leaseStartDate?: string | null;
    leaseEndDate?: string | null;
    monthlyRent?: number;
    depositAmount?: number;
    accepted?: boolean;
    signedAt?: string | null;
    signatureText?: string | null;
}

export interface ExportAgreementPdfParams {
    mode: 'blank' | 'prefilled';
    template: PrintableAgreementTemplate;
    tenantData?: PrintableAgreementTenantData;
    orgProfile?: OrgProfileMeta;
    autoPrint?: boolean;
}

const DEFAULT_ORG: Required<OrgProfileMeta> = {
    companyName: 'ALPHA RENTAL MANAGEMENT SYSTEM (ARMS)',
    phone: '',
    email: '',
    address: 'Republic of Kenya • Residential Tenancy Hardcopy',
    logoUrl: '',
};

function escapeHtml(raw: unknown): string {
    return String(raw ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function mergeOrg(org?: OrgProfileMeta): Required<OrgProfileMeta> {
    return {
        companyName: org?.companyName?.trim() || DEFAULT_ORG.companyName,
        phone: org?.phone?.trim() || '',
        email: org?.email?.trim() || '',
        address: org?.address?.trim() || DEFAULT_ORG.address,
        logoUrl: org?.logoUrl?.trim() || '',
    };
}

function fmtCurrency(n?: number | null): string {
    const num = Number(n) || 0;
    return num > 0 ? `KES ${num.toLocaleString('en-KE')}` : '';
}

function fmtLongDate(d?: string | null): string {
    if (!d) return '';
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString('en-KE', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    });
}

const BLANK_LINE = '<span class="fill-blank">&nbsp;</span>';
const SHORT_BLANK = '<span class="fill-blank short">&nbsp;</span>';

/**
 * Replaces template placeholder tags cleanly using HTML-escaped values (in prefilled mode)
 * or crisp pen-fillable horizontal lines (in blank mode or missing optional fields).
 */
function interpolateTemplateContent(
    rawContent: string,
    mode: 'blank' | 'prefilled',
    template: PrintableAgreementTemplate,
    td?: PrintableAgreementTenantData
): string {
    const adminName = template.admin_name?.trim() || '';
    const isPrefilled = mode === 'prefilled' && Boolean(td);

    const valOrBlank = (val: string, short = false) =>
        val
            ? `<strong class="prefilled-val">${escapeHtml(val)}</strong>`
            : short
            ? SHORT_BLANK
            : BLANK_LINE;

    const map: Record<string, string> = {
        admin_name: valOrBlank(adminName || 'The Landlord / Managing Agent'),
        tenant_name: isPrefilled ? valOrBlank(td?.tenantName?.trim() || '') : BLANK_LINE,
        unit_name: isPrefilled ? valOrBlank(td?.unitName?.trim() || '', true) : SHORT_BLANK,
        location_name: isPrefilled ? valOrBlank(td?.locationName?.trim() || '') : BLANK_LINE,
        lease_start_date: isPrefilled
            ? valOrBlank(fmtLongDate(td?.leaseStartDate) || '', true)
            : SHORT_BLANK,
        lease_end_date: isPrefilled
            ? valOrBlank(td?.leaseEndDate ? fmtLongDate(td.leaseEndDate) : 'Month-to-Month / Open', true)
            : SHORT_BLANK,
        monthly_rent:
            isPrefilled && Number(td?.monthlyRent) > 0
                ? valOrBlank(fmtCurrency(td?.monthlyRent), true)
                : `KES ${SHORT_BLANK}`,
        deposit_amount:
            isPrefilled && Number(td?.depositAmount) > 0
                ? valOrBlank(fmtCurrency(td?.depositAmount), true)
                : `KES ${SHORT_BLANK}`,
    };

    // Escape non-tag text first, then substitute {{tag}} tokens safely
    let html = escapeHtml(rawContent);

    // Replace digital-only sign-off wording for physical A4 hardcopy forms unless digitally signed
    if (!(isPrefilled && td?.accepted && td?.signatureText)) {
        html = html.replace(
            /By digitally signing this agreement on the mobile application,\s*the Tenant confirms/gi,
            'By signing below (or digitally via the ARMS mobile portal), the Tenant confirms'
        );
    }

    html = html.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
        const normalized = key.toLowerCase();
        return map[normalized] ?? SHORT_BLANK;
    });

    return html;
}

/**
 * Formats plain-text legal template lines into clean structured A4 clauses
 * so section titles stay attached to their paragraphs across page breaks.
 */
function formatClausesHtml(interpolatedText: string): string {
    const blocks = interpolatedText
        .split(/\r?\n\s*\r?\n/)
        .map((b) => b.trim())
        .filter(Boolean);

    return blocks
        .map((block, idx) => {
            const lines = block.split(/\r?\n/).map((l) => l.trimEnd());
            const firstLine = lines[0]?.trim() || '';

            // Skip duplicate bare document heading if already printed in the official banner
            if (idx === 0 && /^[A-Z\s]{6,60}$/.test(firstLine) && firstLine.includes('AGREEMENT')) {
                const rest = lines.slice(1).join('<br/>').trim();
                return rest ? `<p class="clause-intro">${rest}</p>` : '';
            }

            // Numbered legal clause e.g. "1. TERM OF TENANCY"
            if (/^\d+\.\s+[A-Z0-9\s&/,()-]{3,}$/.test(firstLine)) {
                const body = lines.slice(1).join('<br/>');
                return `<section class="clause-block">
                    <h3 class="clause-title">${firstLine}</h3>
                    ${body ? `<p class="clause-body">${body}</p>` : ''}
                </section>`;
            }

            // Highlighted legal notice (e.g. 10% late penalty note)
            if (/^NOTE\s*:/i.test(firstLine)) {
                return `<div class="clause-note">${lines.join('<br/>')}</div>`;
            }

            // Parties block (LANDLORD / TENANT / PREMISES)
            if (lines.some((l) => /^(LANDLORD|TENANT|PREMISES)\s*:/i.test(l.trim()))) {
                return `<div class="parties-box">${lines
                    .map((l) => `<div class="party-row">${l}</div>`)
                    .join('')}</div>`;
            }

            return `<p class="clause-para">${lines.join('<br/>')}</p>`;
        })
        .filter(Boolean)
        .join('\n');
}

export function buildAgreementPrintHtml(params: ExportAgreementPdfParams): string {
    const { mode, template, tenantData, orgProfile, autoPrint = false } = params;
    const org = mergeOrg(orgProfile);
    const isPrefilled = mode === 'prefilled' && Boolean(tenantData);

    const orgSubline = [
        org.address,
        org.phone ? `Tel: ${org.phone}` : '',
        org.email ? `Email: ${org.email}` : '',
    ]
        .filter(Boolean)
        .join('  •  ');

    const refCode = isPrefilled && tenantData?.agreementId
        ? `AGR-${String(tenantData.agreementId).padStart(4, '0')}`
        : isPrefilled && tenantData?.tenantId
        ? `TEN-${String(tenantData.tenantId).padStart(4, '0')}`
        : 'HARDCOPY-FORM';

    const docTitle = template.title?.trim() || 'Residential Tenancy Agreement';
    const docVersion = template.version?.trim() || 'v1.0';
    const printedDate = fmtLongDate(new Date().toISOString());

    const interpolated = interpolateTemplateContent(
        template.content || '',
        mode,
        template,
        tenantData
    );
    const bodyClausesHtml = formatClausesHtml(interpolated);

    const summaryTenantName = isPrefilled && tenantData?.tenantName ? escapeHtml(tenantData.tenantName) : BLANK_LINE;
    const summaryIdNo = isPrefilled && tenantData?.idNumber ? escapeHtml(tenantData.idNumber) : SHORT_BLANK;
    const summaryPhone = isPrefilled && tenantData?.phone ? escapeHtml(tenantData.phone) : SHORT_BLANK;
    const summaryUnit = isPrefilled && tenantData?.unitName && tenantData.unitName !== '—'
        ? escapeHtml(tenantData.unitName)
        : SHORT_BLANK;
    const summaryEstate = isPrefilled && tenantData?.locationName && tenantData.locationName !== '—'
        ? escapeHtml(tenantData.locationName)
        : SHORT_BLANK;
    const summaryRent =
        isPrefilled && Number(tenantData?.monthlyRent) > 0
            ? escapeHtml(fmtCurrency(tenantData?.monthlyRent))
            : `KES ${SHORT_BLANK}`;
    const summaryDeposit =
        isPrefilled && Number(tenantData?.depositAmount) > 0
            ? escapeHtml(fmtCurrency(tenantData?.depositAmount))
            : `KES ${SHORT_BLANK}`;
    const summaryStart =
        isPrefilled && tenantData?.leaseStartDate
            ? escapeHtml(fmtLongDate(tenantData.leaseStartDate))
            : SHORT_BLANK;

    const adminDisplayName = template.admin_name?.trim() || '________________________';
    const adminDisplayTitle = template.admin_title?.trim() || 'Landlord / Property Manager';
    const hasDigitalTenantSig = Boolean(isPrefilled && tenantData?.accepted && tenantData?.signatureText);

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(docTitle)} — ${isPrefilled && tenantData?.tenantName ? escapeHtml(tenantData.tenantName) : 'Signable A4 Hardcopy'}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 14mm 14mm 14mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: 'Georgia', 'Times New Roman', serif;
      color: #111827;
      background: #eef2f7;
      font-size: 10.5pt;
      line-height: 1.48;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 50;
      background: #0f172a;
      color: #f8fafc;
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-family: 'Segoe UI', system-ui, sans-serif;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.25);
    }
    .toolbar-info {
      font-size: 12.5px;
      color: #cbd5e1;
    }
    .toolbar-info strong {
      color: #fff;
      font-weight: 700;
    }
    .toolbar-actions {
      display: flex;
      gap: 10px;
      align-items: center;
    }
    .btn {
      border: none;
      border-radius: 999px;
      padding: 9px 18px;
      font-size: 12.5px;
      font-weight: 800;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: 'Segoe UI', system-ui, sans-serif;
    }
    .btn-primary {
      background: linear-gradient(135deg, #2563eb, #059669);
      color: #fff;
      box-shadow: 0 3px 10px rgba(5, 150, 105, 0.35);
    }
    .btn-secondary {
      background: #334155;
      color: #f1f5f9;
    }
    .sheet {
      width: 210mm;
      min-height: 297mm;
      margin: 18px auto 32px auto;
      background: #ffffff;
      padding: 14mm 15mm;
      box-shadow: 0 10px 35px rgba(15, 23, 42, 0.14);
      border-radius: 4px;
    }
    .doc-header {
      border-bottom: 2.5px solid #0f172a;
      padding-bottom: 10px;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
    }
    .org-wrap {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .org-logo {
      width: 48px;
      height: 48px;
      object-fit: contain;
      border-radius: 6px;
      border: 1px solid #e2e8f0;
      padding: 2px;
    }
    .org-name {
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 13pt;
      font-weight: 900;
      letter-spacing: 0.03em;
      color: #0f172a;
      text-transform: uppercase;
    }
    .org-sub {
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 8.5pt;
      color: #475569;
      margin-top: 2px;
    }
    .doc-meta {
      text-align: right;
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 8.5pt;
      color: #334155;
      white-space: nowrap;
    }
    .doc-meta strong {
      color: #0f172a;
    }
    .title-banner {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 4px solid #1e3a8a;
      padding: 9px 13px;
      margin-bottom: 12px;
      text-align: center;
    }
    .title-banner h1 {
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 13pt;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #0f172a;
    }
    .title-banner p {
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 8.5pt;
      color: #475569;
      margin-top: 2px;
    }
    .schedule-grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 9pt;
    }
    .schedule-grid td {
      border: 1px solid #cbd5e1;
      padding: 5px 8px;
      vertical-align: middle;
    }
    .schedule-grid td.lbl {
      background: #f1f5f9;
      font-weight: 700;
      color: #334155;
      width: 18%;
      font-size: 8.3pt;
      text-transform: uppercase;
    }
    .schedule-grid td.val {
      width: 32%;
      color: #0f172a;
      font-weight: 600;
    }
    .fill-blank {
      display: inline-block;
      min-width: 155px;
      border-bottom: 1.2px solid #334155;
      height: 1em;
      vertical-align: baseline;
    }
    .fill-blank.short {
      min-width: 95px;
    }
    .prefilled-val {
      font-weight: 700;
      color: #0f172a;
      border-bottom: 1px dotted #64748b;
      padding: 0 2px;
    }
    .parties-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      padding: 8px 12px;
      margin-bottom: 10px;
      border-radius: 3px;
    }
    .party-row {
      margin: 3px 0;
      font-size: 10pt;
    }
    .clause-intro {
      margin-bottom: 8px;
      text-align: justify;
    }
    .clause-block {
      margin-bottom: 9px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .clause-title {
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 9.8pt;
      font-weight: 800;
      color: #1e293b;
      margin-bottom: 2px;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    .clause-body, .clause-para {
      text-align: justify;
      font-size: 10pt;
      margin-bottom: 7px;
    }
    .clause-note {
      background: #fffbeb;
      border: 1px solid #f59e0b;
      border-left: 4px solid #d97706;
      padding: 7px 10px;
      margin: 8px 0 10px 0;
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 9pt;
      font-weight: 700;
      color: #92400e;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .execution-section {
      margin-top: 16px;
      padding-top: 10px;
      border-top: 2px solid #0f172a;
      break-inside: avoid;
      page-break-inside: avoid;
      font-family: 'Segoe UI', system-ui, sans-serif;
    }
    .exec-heading {
      font-size: 9.5pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #0f172a;
      margin-bottom: 6px;
    }
    .exec-lead {
      font-size: 8.8pt;
      color: #334155;
      margin-bottom: 10px;
      font-style: italic;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }
    .sig-box {
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 10px 12px;
      background: #ffffff;
    }
    .sig-box-title {
      font-size: 8.2pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #1e3a8a;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 4px;
      margin-bottom: 8px;
    }
    .sig-area {
      height: 46px;
      display: flex;
      align-items: flex-end;
      padding-bottom: 3px;
      border-bottom: 1.2px solid #334155;
      margin-bottom: 7px;
    }
    .sig-area img {
      max-height: 42px;
      max-width: 170px;
      object-fit: contain;
    }
    .sig-field {
      font-size: 8.5pt;
      color: #334155;
      margin-top: 5px;
      display: flex;
      justify-content: space-between;
      gap: 6px;
      align-items: baseline;
    }
    .sig-field .k {
      font-weight: 700;
      white-space: nowrap;
      color: #475569;
    }
    .sig-field .v {
      flex: 1;
      border-bottom: 1px dotted #64748b;
      min-height: 14px;
      font-weight: 700;
      color: #0f172a;
    }
    .digital-badge {
      display: inline-block;
      margin-top: 4px;
      padding: 2px 7px;
      background: #ecfdf5;
      border: 1px solid #10b981;
      color: #047857;
      border-radius: 4px;
      font-size: 7.8pt;
      font-weight: 700;
    }
    .witness-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-top: 10px;
    }
    .witness-box {
      border: 1px dashed #94a3b8;
      border-radius: 4px;
      padding: 8px 11px;
      font-size: 8.3pt;
    }
    .witness-box .w-title {
      font-size: 7.8pt;
      font-weight: 800;
      color: #475569;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    .doc-footer {
      margin-top: 12px;
      padding-top: 6px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 7.5pt;
      color: #64748b;
    }
    @media print {
      body {
        background: #ffffff;
        padding: 0;
      }
      .no-print {
        display: none !important;
      }
      .sheet {
        width: auto;
        min-height: auto;
        margin: 0;
        padding: 0;
        box-shadow: none;
        border-radius: 0;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <div class="toolbar-info">
      <strong>A4 Hardcopy Ready</strong> • Click Print/Save and choose <strong>Save as PDF</strong> (Paper: <strong>A4</strong>) or send directly to printer.
    </div>
    <div class="toolbar-actions">
      <button class="btn btn-primary" onclick="window.print()">⬇️ Print / Save as A4 PDF</button>
      <button class="btn btn-secondary" onclick="window.close()">Close</button>
    </div>
  </div>

  <div class="sheet">
    <div class="doc-header">
      <div class="org-wrap">
        ${org.logoUrl ? `<img src="${escapeHtml(org.logoUrl)}" alt="Logo" class="org-logo" />` : ''}
        <div>
          <div class="org-name">${escapeHtml(org.companyName)}</div>
          <div class="org-sub">${escapeHtml(orgSubline)}</div>
        </div>
      </div>
      <div class="doc-meta">
        <div>Ref: <strong>${escapeHtml(refCode)}</strong></div>
        <div>Version: <strong>${escapeHtml(docVersion)}</strong></div>
        <div>Date: <strong>${escapeHtml(printedDate)}</strong></div>
      </div>
    </div>

    <div class="title-banner">
      <h1>${escapeHtml(docTitle)}</h1>
      <p>Physical Hardcopy Tenancy Contract • Republic of Kenya</p>
    </div>

    <table class="schedule-grid">
      <tr>
        <td class="lbl">Tenant Name</td>
        <td class="val">${summaryTenantName}</td>
        <td class="lbl">ID / Passport No.</td>
        <td class="val">${summaryIdNo}</td>
      </tr>
      <tr>
        <td class="lbl">Estate / Property</td>
        <td class="val">${summaryEstate}</td>
        <td class="lbl">Phone No.</td>
        <td class="val">${summaryPhone}</td>
      </tr>
      <tr>
        <td class="lbl">Unit / House No.</td>
        <td class="val">${summaryUnit}</td>
        <td class="lbl">Lease Start Date</td>
        <td class="val">${summaryStart}</td>
      </tr>
      <tr>
        <td class="lbl">Monthly Rent</td>
        <td class="val">${summaryRent}</td>
        <td class="lbl">Security Deposit</td>
        <td class="val">${summaryDeposit}</td>
      </tr>
    </table>

    <div class="clauses-wrap">
      ${bodyClausesHtml}
    </div>

    <div class="execution-section">
      <div class="exec-heading">Execution &amp; Physical Signatures (A4 Hardcopy)</div>
      <p class="exec-lead">
        IN WITNESS WHEREOF, the Landlord/Agent and the Tenant have read, understood, and signed this Tenancy Agreement on the date stated below.
      </p>

      <div class="sig-grid">
        <div class="sig-box">
          <div class="sig-box-title">For Landlord / Property Management</div>
          <div class="sig-area">
            ${template.admin_signature_url ? `<img src="${escapeHtml(template.admin_signature_url)}" alt="Landlord Signature" />` : ''}
          </div>
          <div class="sig-field"><span class="k">Name:</span><span class="v">${escapeHtml(adminDisplayName)}</span></div>
          <div class="sig-field"><span class="k">Title / Role:</span><span class="v">${escapeHtml(adminDisplayTitle)}</span></div>
          <div class="sig-field"><span class="k">Date &amp; Stamp:</span><span class="v"></span></div>
        </div>

        <div class="sig-box">
          <div class="sig-box-title">Tenant Signature &amp; Acknowledgment</div>
          <div class="sig-area">
            ${hasDigitalTenantSig ? `<span style="font-style:italic;font-size:12pt;color:#0f172a;">${escapeHtml(tenantData?.signatureText)}</span>` : ''}
          </div>
          <div class="sig-field"><span class="k">Full Name:</span><span class="v">${isPrefilled && tenantData?.tenantName ? escapeHtml(tenantData.tenantName) : ''}</span></div>
          <div class="sig-field"><span class="k">National ID / PP:</span><span class="v">${isPrefilled && tenantData?.idNumber ? escapeHtml(tenantData.idNumber) : ''}</span></div>
          <div class="sig-field"><span class="k">Date Signed:</span><span class="v">${hasDigitalTenantSig && tenantData?.signedAt ? escapeHtml(fmtLongDate(tenantData.signedAt)) : ''}</span></div>
          ${hasDigitalTenantSig ? `<div class="digital-badge">✓ Digitally Verified on Mobile App (${escapeHtml(fmtLongDate(tenantData?.signedAt))})</div>` : ''}
        </div>
      </div>

      <div class="witness-grid">
        <div class="witness-box">
          <div class="w-title">Landlord Witness</div>
          <div class="sig-field"><span class="k">Name:</span><span class="v"></span></div>
          <div class="sig-field"><span class="k">ID No. &amp; Sign:</span><span class="v"></span></div>
        </div>
        <div class="witness-box">
          <div class="w-title">Tenant Witness / Next of Kin</div>
          <div class="sig-field"><span class="k">Name:</span><span class="v"></span></div>
          <div class="sig-field"><span class="k">ID No. &amp; Sign:</span><span class="v"></span></div>
        </div>
      </div>
    </div>

    <div class="doc-footer">
      <span>${escapeHtml(org.companyName)} • Official Residential Tenancy Agreement</span>
      <span>Ref: ${escapeHtml(refCode)} • ${escapeHtml(docVersion)}</span>
    </div>
  </div>

  ${autoPrint ? `<script>window.onload = function() { setTimeout(function() { window.print(); }, 300); };</script>` : ''}
</body>
</html>`;
}

export function openAgreementPdfPrintWindow(params: ExportAgreementPdfParams): boolean {
    const html = buildAgreementPrintHtml(params);
    const w = window.open('', '_blank', 'width=960,height=920');
    if (!w) {
        return false;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
    return true;
}
