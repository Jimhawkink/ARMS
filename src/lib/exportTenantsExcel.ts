/**
 * ARMS — Ultra-Premium Tenant Financial Excel & PDF Export Suite
 * Produces centered Organization Header banners, auto-sized generous columns & rows,
 * multi-sheet Excel workbooks (Master Roll + Estate Breakdown), and print-ready A4 PDF reports.
 */

export interface OrgProfileMeta {
    companyName?: string;
    phone?: string;
    email?: string;
    address?: string;
    logoUrl?: string;
}

export interface TenantExportRow {
    no: number;
    folioId?: string;
    name: string;
    phone: string;
    email: string;
    idNumber: string;
    unit: string;
    location: string;
    moveInDate: string;
    status: string;
    monthlyRent: number;
    depositHeld?: number;
    totalOwed: number;
    totalPaid: number;
    outstandingBalance: number;
    penalty: number;
    monthsBehind: number;
}

const DEFAULT_ORG: Required<OrgProfileMeta> = {
    companyName: 'ARMS — APARTMENT & RENTAL MANAGEMENT SYSTEM',
    phone: '',
    email: '',
    address: 'Official Tenant Portfolio & Financial Ledger',
    logoUrl: '',
};

function mergeOrg(org?: OrgProfileMeta): Required<OrgProfileMeta> {
    return {
        companyName: org?.companyName?.trim() || DEFAULT_ORG.companyName,
        phone: org?.phone?.trim() || '',
        email: org?.email?.trim() || '',
        address: org?.address?.trim() || DEFAULT_ORG.address,
        logoUrl: org?.logoUrl?.trim() || '',
    };
}

function escapeHtml(raw: unknown): string {
    return String(raw ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function formatOrgSubline(org: Required<OrgProfileMeta>): string {
    const parts = [
        org.address,
        org.phone ? `Tel: ${org.phone}` : '',
        org.email ? `Email: ${org.email}` : '',
    ].filter(Boolean);
    return parts.join('   •   ') || DEFAULT_ORG.address;
}

function colLetter(n: number): string {
    let s = '';
    let num = n;
    while (num > 0) {
        const rem = (num - 1) % 26;
        s = String.fromCharCode(65 + rem) + s;
        num = Math.floor((num - 1) / 26);
    }
    return s;
}

const thinBorder = (argb = 'FFCBD5E1') => ({
    top: { style: 'thin' as const, color: { argb } },
    left: { style: 'thin' as const, color: { argb } },
    bottom: { style: 'thin' as const, color: { argb } },
    right: { style: 'thin' as const, color: { argb } },
});

const medBorder = (argb = 'FF1E293B') => ({
    top: { style: 'medium' as const, color: { argb } },
    left: { style: 'medium' as const, color: { argb } },
    bottom: { style: 'medium' as const, color: { argb } },
    right: { style: 'medium' as const, color: { argb } },
});

/**
 * Generates a dual-sheet Executive Aurora `.xlsx` workbook featuring:
 * - Organization Header banner + contact sub-bar + report banner
 * - 4 color-coded summary KPI strips
 * - Multi-band dark navy/purple/blue/rose-emerald header row
 * - Generous row heights (28pt) and dynamically auto-fitted wide columns
 * - Totals row, sign-off strip, and Sheet 2 Estate Summary
 */
export async function exportTenantsToExcel(
    rows: TenantExportRow[],
    reportTitle = 'Tenant Portfolio & Outstanding Balance Schedule',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = mergeOrg(orgProfile);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = org.companyName;
    wb.created = new Date();

    const ws = wb.addWorksheet('Tenant Master Roll', {
        pageSetup: {
            orientation: 'landscape',
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
            margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.25, footer: 0.25 },
        },
        views: [{ state: 'frozen', xSplit: 0, ySplit: 7 }],
    });

    const COLS: Array<{
        key: keyof TenantExportRow;
        header: string;
        minWidth: number;
        headerArgb: string;
        type: 'index' | 'text' | 'currency' | 'center';
    }> = [
        { key: 'no', header: '#', minWidth: 7, headerArgb: 'FF0F172A', type: 'index' },
        { key: 'folioId', header: 'Folio ID', minWidth: 14, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'name', header: 'Tenant Legal Name', minWidth: 32, headerArgb: 'FF5B21B6', type: 'text' },
        { key: 'phone', header: 'Primary Phone', minWidth: 18, headerArgb: 'FF5B21B6', type: 'center' },
        { key: 'idNumber', header: 'National ID', minWidth: 16, headerArgb: 'FF5B21B6', type: 'center' },
        { key: 'email', header: 'Email Address', minWidth: 28, headerArgb: 'FF5B21B6', type: 'text' },
        { key: 'moveInDate', header: 'Move-In Date', minWidth: 16, headerArgb: 'FF1D4ED8', type: 'center' },
        { key: 'location', header: 'Estate / Property', minWidth: 22, headerArgb: 'FF1D4ED8', type: 'text' },
        { key: 'unit', header: 'Unit / Room(s)', minWidth: 20, headerArgb: 'FF1D4ED8', type: 'text' },
        { key: 'monthsBehind', header: 'Months Overdue', minWidth: 16, headerArgb: 'FF0E7490', type: 'center' },
        { key: 'monthlyRent', header: 'Monthly Rent', minWidth: 20, headerArgb: 'FF0E7490', type: 'currency' },
        { key: 'depositHeld', header: 'Deposit Held', minWidth: 20, headerArgb: 'FF0E7490', type: 'currency' },
        { key: 'totalOwed', header: 'Total Owed (Gross)', minWidth: 21, headerArgb: 'FF0E7490', type: 'currency' },
        { key: 'totalPaid', header: 'Total Paid All-Time', minWidth: 21, headerArgb: 'FF059669', type: 'currency' },
        { key: 'penalty', header: 'Late Penalty', minWidth: 18, headerArgb: 'FF9F1239', type: 'currency' },
        { key: 'outstandingBalance', header: 'FIFO Balance Due', minWidth: 22, headerArgb: 'FFBE123C', type: 'currency' },
        { key: 'status', header: 'Lease Status', minWidth: 15, headerArgb: 'FF0F172A', type: 'center' },
    ];

    const lastColLetter = colLetter(COLS.length); // Q (17 columns)
    const computedWidths = COLS.map((c) => Math.max(c.minWidth, c.header.length + 5));

    // Row 1: Organization Name Banner
    ws.mergeCells(`A1:${lastColLetter}1`);
    ws.getRow(1).height = 50;
    const c1 = ws.getCell('A1');
    c1.value = org.companyName.toUpperCase();
    c1.font = { name: 'Calibri', size: 20, bold: true, color: { argb: 'FFFFFFFF' } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF071B45' } };
    c1.alignment = { horizontal: 'center', vertical: 'middle' };
    c1.border = medBorder('FF071B45');

    // Row 2: Organization Address & Contact Sub-Bar
    ws.mergeCells(`A2:${lastColLetter}2`);
    ws.getRow(2).height = 26;
    const c2 = ws.getCell('A2');
    c2.value = formatOrgSubline(org);
    c2.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFE0F2FE' } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    c2.alignment = { horizontal: 'center', vertical: 'middle' };

    // Row 3: Report Title Strip
    ws.mergeCells(`A3:${lastColLetter}3`);
    ws.getRow(3).height = 30;
    const c3 = ws.getCell('A3');
    c3.value = reportTitle.toUpperCase();
    c3.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
    c3.alignment = { horizontal: 'center', vertical: 'middle' };

    // Row 4: Generation Meta Bar
    ws.mergeCells('A4:I4');
    ws.mergeCells(`J4:${lastColLetter}4`);
    ws.getRow(4).height = 24;
    const metaFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFEFF6FF' } };
    const metaFont = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
    const c4Left = ws.getCell('A4');
    c4Left.value = `Generated: ${new Date().toLocaleString('en-KE', { dateStyle: 'full', timeStyle: 'short' })}`;
    c4Left.font = metaFont;
    c4Left.fill = metaFill;
    c4Left.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    c4Left.border = thinBorder('FFBFDBFE');

    const c4Right = ws.getCell('J4');
    c4Right.value = `Prepared By: ${generatedBy}   |   Records in Scope: ${rows.length}`;
    c4Right.font = metaFont;
    c4Right.fill = metaFill;
    c4Right.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
    c4Right.border = thinBorder('FFBFDBFE');

    // Totals Calculations
    const totalRent = rows.reduce((s, r) => s + (Number(r.monthlyRent) || 0), 0);
    const totalDeposits = rows.reduce((s, r) => s + (Number(r.depositHeld) || 0), 0);
    const totalOwedGross = rows.reduce((s, r) => s + (Number(r.totalOwed) || 0), 0);
    const totalPaidAll = rows.reduce((s, r) => s + (Number(r.totalPaid) || 0), 0);
    const totalPenalties = rows.reduce((s, r) => s + (Number(r.penalty) || 0), 0);
    const totalOutstanding = rows.reduce((s, r) => s + (Number(r.outstandingBalance) || 0), 0);

    // Row 5: 4 Executive Summary KPI Cells
    ws.getRow(5).height = 30;
    const kpiBlocks = [
        { range: 'A5:D5', label: `MONTHLY RENT ROLL: KES ${totalRent.toLocaleString()}`, bg: 'FFDBEAFE', fg: 'FF1E40AF', bd: 'FF93C5FD' },
        { range: 'E5:H5', label: `DEPOSITS HELD: KES ${totalDeposits.toLocaleString()}`, bg: 'FFEDE9FE', fg: 'FF5B21B6', bd: 'FFC4B5FD' },
        { range: 'I5:M5', label: `TOTAL PAID ALL-TIME: KES ${totalPaidAll.toLocaleString()}`, bg: 'FFD1FAE5', fg: 'FF065F46', bd: 'FF6EE7B7' },
        { range: `N5:${lastColLetter}5`, label: `OUTSTANDING ARREARS: KES ${totalOutstanding.toLocaleString()}`, bg: 'FFFFE4E6', fg: 'FF9F1239', bd: 'FFFDA4AF' },
    ];
    kpiBlocks.forEach((b) => {
        ws.mergeCells(b.range);
        const cell = ws.getCell(b.range.split(':')[0]);
        cell.value = b.label;
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: b.fg } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: b.bg } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder(b.bd);
    });

    // Row 6: Spacer
    ws.getRow(6).height = 10;

    // Row 7: Multi-Band Colored Header Row
    const headerRow = ws.getRow(7);
    headerRow.height = 34;
    COLS.forEach((col, i) => {
        const cell = headerRow.getCell(i + 1);
        cell.value = col.header.toUpperCase();
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col.headerArgb } };
        cell.alignment = {
            horizontal: col.type === 'currency' ? 'right' : col.type === 'index' || col.type === 'center' ? 'center' : 'left',
            vertical: 'middle',
            wrapText: true,
        };
        cell.border = {
            top: { style: 'medium', color: { argb: 'FF071B45' } },
            left: { style: 'thin', color: { argb: 'FF475569' } },
            bottom: { style: 'medium', color: { argb: 'FF071B45' } },
            right: { style: 'thin', color: { argb: 'FF475569' } },
        };
    });

    // Data Rows (starting Row 8)
    rows.forEach((r, idx) => {
        const rowNum = 8 + idx;
        const row = ws.getRow(rowNum);
        row.height = 28; // Spacious enterprise row height
        const isAlt = idx % 2 === 1;
        const baseBg = isAlt ? 'FFF8FAFF' : 'FFFFFFFF';

        COLS.forEach((col, cIdx) => {
            const cell = row.getCell(cIdx + 1);
            let val: string | number = r[col.key] ?? '';
            if (col.key === 'folioId' && !val) val = `TEN-${String(r.no).padStart(4, '0')}`;
            if (col.key === 'depositHeld') val = Number(r.depositHeld || 0);
            cell.value = val === '' ? '—' : val;

            // Measure dynamic column width cleanly
            const formattedStr = col.type === 'currency' ? `KES ${Number(val || 0).toLocaleString()}` : String(val);
            computedWidths[cIdx] = Math.max(computedWidths[cIdx], Math.min(48, formattedStr.length + 5));

            if (col.type === 'currency') {
                cell.numFmt = '"KES "#,##0';
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
            } else if (col.type === 'index' || col.type === 'center') {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else {
                cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
            }

            cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' }, bold: col.key === 'name' };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };

            if (col.key === 'folioId') {
                cell.font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: 'FF5B21B6' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F3FF' } };
            } else if (col.key === 'outstandingBalance') {
                const owe = Number(r.outstandingBalance) || 0;
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: owe > 0 ? 'FFFFF1F2' : 'FFECFDF5' } };
                cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: owe > 0 ? 'FFBE123C' : 'FF047857' } };
            } else if (col.key === 'totalPaid') {
                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF047857' } };
            } else if (col.key === 'penalty' && Number(r.penalty) > 0) {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF2F2' } };
                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
            } else if (col.key === 'status') {
                const act = r.status === 'Active';
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: act ? 'FFECFDF5' : 'FFF1F5F9' } };
                cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: act ? 'FF047857' : 'FF475569' } };
            } else if (col.key === 'monthsBehind') {
                const mb = Number(r.monthsBehind) || 0;
                cell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: mb >= 3 ? 'FFFEE2E2' : mb >= 1 ? 'FFFEF3C7' : 'FFECFDF5' },
                };
                cell.font = {
                    name: 'Calibri',
                    size: 10,
                    bold: mb > 0,
                    color: { argb: mb >= 3 ? 'FF991B1B' : mb >= 1 ? 'FF92400E' : 'FF065F46' },
                };
            }

            cell.border = thinBorder('FFE2E8F0');
        });
    });

    // Totals Row
    const totalsRowIdx = 8 + rows.length;
    const totalsRow = ws.getRow(totalsRowIdx);
    totalsRow.height = 34;
    const totalsByKey: Partial<Record<keyof TenantExportRow, number | string>> = {
        name: `GRAND TOTALS (${rows.length} TENANTS)`,
        monthlyRent: totalRent,
        depositHeld: totalDeposits,
        totalOwed: totalOwedGross,
        totalPaid: totalPaidAll,
        penalty: totalPenalties,
        outstandingBalance: totalOutstanding,
        status: `${rows.filter((r) => r.status === 'Active').length} Active`,
    };

    COLS.forEach((col, cIdx) => {
        const cell = totalsRow.getCell(cIdx + 1);
        const val = totalsByKey[col.key] ?? '';
        cell.value = val;
        if (col.type === 'currency' && typeof val === 'number') {
            cell.numFmt = '"KES "#,##0';
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
        } else if (col.key === 'name') {
            cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
        } else {
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
        }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
        cell.font = {
            name: 'Calibri',
            size: col.key === 'outstandingBalance' ? 11.5 : 10.5,
            bold: true,
            color: { argb: col.key === 'outstandingBalance' ? 'FFFCD34D' : 'FFFFFFFF' },
        };
        cell.border = {
            top: { style: 'medium', color: { argb: 'FF071B45' } },
            bottom: { style: 'double', color: { argb: 'FF071B45' } },
            left: { style: 'thin', color: { argb: 'FF312E81' } },
            right: { style: 'thin', color: { argb: 'FF312E81' } },
        };
    });

    // Signature & Footer Verification Rows
    const sigRowIdx = totalsRowIdx + 2;
    ws.getRow(sigRowIdx).height = 24;
    ws.mergeCells(`A${sigRowIdx}:E${sigRowIdx}`);
    ws.mergeCells(`F${sigRowIdx}:K${sigRowIdx}`);
    ws.mergeCells(`L${sigRowIdx}:${lastColLetter}${sigRowIdx}`);
    ['A', 'F', 'L'].forEach((col, idx) => {
        const labels = ['Prepared By: __________________________', 'Verified By (Caretaker/Mgr): _____________________', 'Approved By (Director): ______________________'];
        const c = ws.getCell(`${col}${sigRowIdx}`);
        c.value = labels[idx];
        c.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF475569' } };
        c.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    const footerRowIdx = sigRowIdx + 2;
    ws.mergeCells(`A${footerRowIdx}:${lastColLetter}${footerRowIdx}`);
    ws.getRow(footerRowIdx).height = 20;
    const footerCell = ws.getCell(`A${footerRowIdx}`);
    footerCell.value = `${org.companyName}   •   Confidential Tenant Ledger   •   Generated ${new Date().toLocaleString('en-KE')}`;
    footerCell.font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF64748B' } };
    footerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    footerCell.alignment = { horizontal: 'center', vertical: 'middle' };
    footerCell.border = thinBorder('FFE2E8F0');

    // Apply computed generous widths & autoFilter
    COLS.forEach((_, idx) => {
        ws.getColumn(idx + 1).width = computedWidths[idx];
    });
    ws.autoFilter = { from: { row: 7, column: 1 }, to: { row: 7 + Math.max(rows.length, 1), column: COLS.length } };
    ws.headerFooter.oddHeader = `&C&"Calibri,Bold"&12${org.companyName} — ${reportTitle}`;
    ws.headerFooter.oddFooter = '&L&8Confidential&C&8Page &P of &N&R&8ARMS Export';

    // ── Sheet 2: Estate Breakdown Summary ──
    const wsEstates = wb.addWorksheet('Estate Summary', {
        pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
        views: [{ state: 'frozen', ySplit: 4 }],
    });

    const estateMap = new Map<
        string,
        {
            estate: string;
            tenants: number;
            active: number;
            debtors: number;
            rentRoll: number;
            deposits: number;
            paidAll: number;
            penalties: number;
            arrears: number;
        }
    >();

    rows.forEach((r) => {
        const key = r.location || 'Unassigned';
        const cur = estateMap.get(key) || {
            estate: key,
            tenants: 0,
            active: 0,
            debtors: 0,
            rentRoll: 0,
            deposits: 0,
            paidAll: 0,
            penalties: 0,
            arrears: 0,
        };
        cur.tenants += 1;
        if (r.status === 'Active') cur.active += 1;
        if ((r.outstandingBalance || 0) > 0) cur.debtors += 1;
        cur.rentRoll += Number(r.monthlyRent) || 0;
        cur.deposits += Number(r.depositHeld) || 0;
        cur.paidAll += Number(r.totalPaid) || 0;
        cur.penalties += Number(r.penalty) || 0;
        cur.arrears += Number(r.outstandingBalance) || 0;
        estateMap.set(key, cur);
    });

    const estateRows = Array.from(estateMap.values()).sort((a, b) => b.arrears - a.arrears || b.rentRoll - a.rentRoll);
    const estCols = [
        { header: 'Estate / Property', width: 28, align: 'left' as const },
        { header: 'Total Folios', width: 14, align: 'center' as const },
        { header: 'Active Leases', width: 14, align: 'center' as const },
        { header: 'In Debt', width: 12, align: 'center' as const },
        { header: 'Monthly Rent Roll', width: 22, align: 'right' as const },
        { header: 'Deposits Held', width: 20, align: 'right' as const },
        { header: 'Paid All-Time', width: 22, align: 'right' as const },
        { header: 'Late Penalties', width: 18, align: 'right' as const },
        { header: 'Arrears Balance Due', width: 22, align: 'right' as const },
    ];

    wsEstates.mergeCells('A1:I1');
    wsEstates.getRow(1).height = 42;
    const ec1 = wsEstates.getCell('A1');
    ec1.value = `${org.companyName.toUpperCase()} — ESTATE SUMMARY`;
    ec1.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
    ec1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF071B45' } };
    ec1.alignment = { horizontal: 'center', vertical: 'middle' };

    wsEstates.mergeCells('A2:I2');
    wsEstates.getRow(2).height = 24;
    const ec2 = wsEstates.getCell('A2');
    ec2.value = formatOrgSubline(org);
    ec2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    ec2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    ec2.alignment = { horizontal: 'center', vertical: 'middle' };

    wsEstates.getRow(3).height = 8;

    const estHead = wsEstates.getRow(4);
    estHead.height = 30;
    estCols.forEach((c, idx) => {
        const cell = estHead.getCell(idx + 1);
        cell.value = c.header.toUpperCase();
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx >= 7 ? 'FFBE123C' : 'FF0F172A' } };
        cell.alignment = { horizontal: c.align, vertical: 'middle' };
    });

    estateRows.forEach((e, idx) => {
        const r = wsEstates.getRow(5 + idx);
        r.height = 26;
        const vals = [e.estate, e.tenants, e.active, e.debtors, e.rentRoll, e.deposits, e.paidAll, e.penalties, e.arrears];
        vals.forEach((v, cIdx) => {
            const cell = r.getCell(cIdx + 1);
            cell.value = v;
            cell.alignment = { horizontal: estCols[cIdx].align, vertical: 'middle', indent: estCols[cIdx].align === 'left' ? 1 : 0 };
            if (cIdx >= 4) cell.numFmt = '"KES "#,##0';
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFF8FAFF' : 'FFFFFFFF' } };
            cell.font = {
                name: 'Calibri',
                size: 10,
                bold: cIdx === 0 || cIdx === 8,
                color: { argb: cIdx === 8 && e.arrears > 0 ? 'FFBE123C' : 'FF1E293B' },
            };
            cell.border = thinBorder('FFE2E8F0');
        });
    });

    estCols.forEach((c, idx) => {
        wsEstates.getColumn(idx + 1).width = c.width;
    });

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ARMS_Tenant_Master_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Opens an Executive Aurora A4 Landscape PDF print document with Organization Header,
 * 5 executive KPI cards, grouped 4-band table header, totals strip, and official signature block.
 */
export function exportTenantsToPDF(
    rows: TenantExportRow[],
    reportTitle = 'Tenant Portfolio & Outstanding Balance Schedule',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const org = mergeOrg(orgProfile);
    const totalRent = rows.reduce((s, r) => s + (Number(r.monthlyRent) || 0), 0);
    const totalDeposits = rows.reduce((s, r) => s + (Number(r.depositHeld) || 0), 0);
    const totalPaid = rows.reduce((s, r) => s + (Number(r.totalPaid) || 0), 0);
    const totalPenalty = rows.reduce((s, r) => s + (Number(r.penalty) || 0), 0);
    const totalBalance = rows.reduce((s, r) => s + (Number(r.outstandingBalance) || 0), 0);

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(org.companyName)} — ${escapeHtml(reportTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Inter', 'Segoe UI', system-ui, sans-serif; }
    body { padding: 24px; color: #0f172a; background: #ffffff; }
    .toolbar { display: flex; justify-content: flex-end; gap: 10px; margin-bottom: 16px; }
    .btn-print {
      background: linear-gradient(135deg, #071b45, #4f46e5, #059669);
      color: #fff; border: none; padding: 10px 22px; border-radius: 999px;
      font-weight: 800; cursor: pointer; font-size: 13px; box-shadow: 0 6px 16px rgba(79,70,229,0.28);
    }
    .header-box {
      background: linear-gradient(125deg, #071b45 0%, #1d4ed8 55%, #059669 100%);
      color: #ffffff; padding: 22px 26px; border-radius: 18px; margin-bottom: 16px;
      display: flex; align-items: center; justify-content: space-between; gap: 20px;
    }
    .org-left { display: flex; align-items: center; gap: 16px; }
    .org-logo { width: 54px; height: 54px; border-radius: 14px; object-fit: cover; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3); }
    .org-name { font-size: 20px; font-weight: 900; letter-spacing: 0.04em; }
    .org-sub { font-size: 11px; color: #bae6fd; margin-top: 4px; font-weight: 600; }
    .report-right { text-align: right; }
    .report-title { font-size: 14px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.04em; color: #a7f3d0; }
    .report-meta { font-size: 11px; color: #e0e7ff; margin-top: 4px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 16px; }
    .kpi-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 10px 12px; }
    .kpi-card.blue { border-top: 3px solid #2563eb; }
    .kpi-card.purple { border-top: 3px solid #7c3aed; }
    .kpi-card.emerald { border-top: 3px solid #059669; }
    .kpi-card.amber { border-top: 3px solid #d97706; }
    .kpi-card.rose { border-top: 3px solid #e11d48; }
    .kpi-label { font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }
    .kpi-val { font-size: 15px; font-weight: 900; color: #0f172a; margin-top: 3px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; border: 1px solid #cbd5e1; }
    .band-dark { background: #0f172a; color: #fff; }
    .band-purple { background: #5b21b6; color: #fff; }
    .band-blue { background: #1d4ed8; color: #fff; }
    .band-rose { background: #9f1239; color: #fff; }
    thead tr.band-row th { padding: 7px 8px; font-size: 9.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.05em; border: 1px solid rgba(255,255,255,0.2); }
    thead tr.col-row th { background: #f1f5f9; color: #1e293b; padding: 8px 8px; font-size: 9.5px; font-weight: 800; text-transform: uppercase; border: 1px solid #cbd5e1; }
    tbody td { padding: 7px 8px; border: 1px solid #e2e8f0; color: #1e293b; vertical-align: middle; }
    tbody tr:nth-child(even) { background: #f8faff; }
    tfoot td { background: #1e1b4b; color: #ffffff; font-weight: 900; padding: 9px 8px; font-size: 11px; border: 1px solid #312e81; }
    .text-left { text-align: left; }
    .text-center { text-align: center; }
    .text-right { text-align: right; font-variant-numeric: tabular-nums; font-family: ui-monospace, monospace; }
    .badge-debt { color: #be123c; font-weight: 900; }
    .badge-clear { color: #047857; font-weight: 800; }
    .signatures { display: grid; grid-template-columns: repeat(3, 1fr); gap: 28px; margin-top: 28px; }
    .sig-box { border-top: 1px dashed #94a3b8; padding-top: 8px; font-size: 10.5px; font-weight: 700; color: #475569; text-align: center; }
    .footer { margin-top: 18px; text-align: center; font-size: 10px; color: #64748b; }
    @media print {
      body { padding: 0; }
      .toolbar { display: none; }
      * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn-print" onclick="window.print()">Print / Save Ultra-Premium PDF</button>
  </div>

  <div class="header-box">
    <div class="org-left">
      ${org.logoUrl ? `<img src="${escapeHtml(org.logoUrl)}" class="org-logo" alt="Logo" />` : ''}
      <div>
        <div class="org-name">${escapeHtml(org.companyName)}</div>
        <div class="org-sub">${escapeHtml(formatOrgSubline(org))}</div>
      </div>
    </div>
    <div class="report-right">
      <div class="report-title">${escapeHtml(reportTitle)}</div>
      <div class="report-meta">
        Prepared by ${escapeHtml(generatedBy)} &nbsp;•&nbsp; ${new Date().toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })} &nbsp;•&nbsp; ${rows.length} Folios
      </div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card blue"><div class="kpi-label">Tenants in Schedule</div><div class="kpi-val">${rows.length} (${rows.filter((r) => r.status === 'Active').length} Active)</div></div>
    <div class="kpi-card purple"><div class="kpi-label">Monthly Rent Roll</div><div class="kpi-val">KES ${totalRent.toLocaleString()}</div></div>
    <div class="kpi-card amber"><div class="kpi-label">Deposits Held</div><div class="kpi-val">KES ${totalDeposits.toLocaleString()}</div></div>
    <div class="kpi-card emerald"><div class="kpi-label">Total Paid All-Time</div><div class="kpi-val">KES ${totalPaid.toLocaleString()}</div></div>
    <div class="kpi-card rose"><div class="kpi-label">FIFO Arrears Due</div><div class="kpi-val" style="color:#be123c">KES ${totalBalance.toLocaleString()}</div></div>
  </div>

  <table>
    <thead>
      <tr class="band-row">
        <th colspan="3" class="band-dark text-left">Folio &amp; Move-In</th>
        <th colspan="3" class="band-purple text-center">Tenant Identity &amp; Comms</th>
        <th colspan="3" class="band-blue text-center">Estate, Unit &amp; Rent</th>
        <th colspan="3" class="band-rose text-center">Collections &amp; FIFO Arrears</th>
      </tr>
      <tr class="col-row">
        <th class="text-center">#</th>
        <th class="text-left">Folio</th>
        <th class="text-left">Move-In</th>
        <th class="text-left">Tenant Name</th>
        <th class="text-left">Phone</th>
        <th class="text-center">Nat ID</th>
        <th class="text-left">Estate &amp; Unit</th>
        <th class="text-right">Monthly Rent</th>
        <th class="text-right">Deposit</th>
        <th class="text-right">Paid All-Time</th>
        <th class="text-right">Balance Due</th>
        <th class="text-center">Status</th>
      </tr>
    </thead>
    <tbody>
      ${rows
          .map(
              (r) => `
      <tr>
        <td class="text-center">${r.no}</td>
        <td class="text-left" style="font-family:monospace;font-weight:800;color:#5b21b6">${escapeHtml(r.folioId || `TEN-${String(r.no).padStart(4, '0')}`)}</td>
        <td class="text-left">${escapeHtml(r.moveInDate || '—')}</td>
        <td class="text-left" style="font-weight:800">${escapeHtml(r.name)}</td>
        <td class="text-left" style="font-family:monospace">${escapeHtml(r.phone || '—')}</td>
        <td class="text-center">${escapeHtml(r.idNumber || '—')}</td>
        <td class="text-left"><b>${escapeHtml(r.location)}</b> · ${escapeHtml(r.unit)}</td>
        <td class="text-right">KES ${(Number(r.monthlyRent) || 0).toLocaleString()}</td>
        <td class="text-right">KES ${(Number(r.depositHeld) || 0).toLocaleString()}</td>
        <td class="text-right" style="color:#047857;font-weight:700">KES ${(Number(r.totalPaid) || 0).toLocaleString()}</td>
        <td class="text-right ${r.outstandingBalance > 0 ? 'badge-debt' : 'badge-clear'}">${r.outstandingBalance > 0 ? `KES ${r.outstandingBalance.toLocaleString()}` : 'Clear'}</td>
        <td class="text-center" style="font-weight:800">${escapeHtml(r.status)}${r.penalty > 0 ? ` (+KES ${r.penalty.toLocaleString()})` : ''}</td>
      </tr>`
          )
          .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="7" class="text-right">PORTFOLIO TOTALS (${rows.length} FOLIOS · PENALTIES KES ${totalPenalty.toLocaleString()}):</td>
        <td class="text-right">KES ${totalRent.toLocaleString()}</td>
        <td class="text-right">KES ${totalDeposits.toLocaleString()}</td>
        <td class="text-right">KES ${totalPaid.toLocaleString()}</td>
        <td class="text-right" style="color:#fcd34d">KES ${totalBalance.toLocaleString()}</td>
        <td class="text-center">VERIFIED</td>
      </tr>
    </tfoot>
  </table>

  <div class="signatures">
    <div class="sig-box">Prepared By: ${escapeHtml(generatedBy)}</div>
    <div class="sig-box">Verified By (Property Manager): ___________________</div>
    <div class="sig-box">Approved By (Director): ___________________</div>
  </div>

  <div class="footer">${escapeHtml(org.companyName)} &nbsp;•&nbsp; Confidential Financial Schedule</div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
}

/**
 * Generates an official A4 single-tenant FIFO Account Statement PDF with Organization Header.
 */
export function exportSingleTenantStatementPDF(params: {
    tenant: any;
    folioId: string;
    currentRent: number;
    baseRent: number;
    depositPaid: number;
    balance: number;
    totalPaid: number;
    months: Array<{ month: string; rent: number; paid: number; balance: number; status: string; isVacation?: boolean }>;
    comrades?: Array<{ name?: string; phone?: string; amount: number; start_month?: string }>;
    orgProfile?: OrgProfileMeta;
}) {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const { tenant, folioId, currentRent, depositPaid, balance, totalPaid, months, comrades = [], orgProfile } = params;
    const org = mergeOrg(orgProfile);

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(org.companyName)} — ${escapeHtml(tenant.tenant_name)} Statement</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Inter', 'Segoe UI', system-ui, sans-serif; }
    body { padding: 24px; color: #0f172a; background: #fff; }
    .toolbar { display: flex; justify-content: flex-end; margin-bottom: 14px; }
    .btn { background: linear-gradient(135deg, #4f46e5, #059669); color: #fff; border: none; padding: 10px 20px; border-radius: 999px; font-weight: 800; cursor: pointer; font-size: 12px; }
    .banner { background: linear-gradient(125deg, #071b45 0%, #4f46e5 60%, #059669 100%); color: #fff; padding: 20px 24px; border-radius: 16px; margin-bottom: 16px; }
    .banner h1 { font-size: 18px; font-weight: 900; letter-spacing: 0.04em; }
    .banner p { font-size: 11px; color: #dbeafe; margin-top: 4px; }
    .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-bottom: 14px; padding: 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; font-size: 11.5px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .kpi { border: 1px solid #e2e8f0; border-top: 3px solid #4f46e5; border-radius: 12px; padding: 10px; background: #fff; text-align: center; }
    .kpi span { display: block; font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase; }
    .kpi strong { display: block; font-size: 14px; font-weight: 900; margin-top: 3px; font-family: monospace; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 10px; }
    th { background: #0f172a; color: #fff; padding: 9px; text-align: left; font-size: 10px; text-transform: uppercase; }
    td { padding: 8px 9px; border-bottom: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8faff; }
    .num { text-align: right; font-family: monospace; font-weight: 700; }
    .sig { display: grid; grid-template-columns: repeat(2, 1fr); gap: 36px; margin-top: 36px; font-size: 11px; color: #475569; text-align: center; }
    .sig div { border-top: 1px dashed #94a3b8; padding-top: 8px; }
    @media print { body { padding: 0; } .toolbar { display: none; } * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } }
  </style>
</head>
<body>
  <div class="toolbar"><button class="btn" onclick="window.print()">Print / Save Statement PDF</button></div>
  <div class="banner">
    <h1>${escapeHtml(org.companyName)}</h1>
    <p>${escapeHtml(formatOrgSubline(org))}</p>
    <p style="margin-top:8px;color:#a7f3d0;font-weight:800">OFFICIAL TENANT FIFO RENT STATEMENT • ${escapeHtml(folioId)}</p>
  </div>
  <div class="meta-grid">
    <div><strong>Tenant Name:</strong> ${escapeHtml(tenant.tenant_name)}<br/><strong>Phone:</strong> ${escapeHtml(tenant.phone || '—')}<br/><strong>National ID:</strong> ${escapeHtml(tenant.id_number || '—')}</div>
    <div><strong>Estate:</strong> ${escapeHtml(tenant.arms_locations?.location_name || '—')}<br/><strong>Unit:</strong> ${escapeHtml(tenant.arms_units?.unit_name || '—')}<br/><strong>Move-In:</strong> ${escapeHtml(tenant.move_in_date || '—')}</div>
  </div>
  <div class="kpi-grid">
    <div class="kpi"><span>Monthly Rent</span><strong>KES ${currentRent.toLocaleString()}</strong></div>
    <div class="kpi" style="border-top-color:#0891b2"><span>Security Deposit</span><strong>KES ${depositPaid.toLocaleString()}</strong></div>
    <div class="kpi" style="border-top-color:#059669"><span>Paid All-Time</span><strong style="color:#047857">KES ${totalPaid.toLocaleString()}</strong></div>
    <div class="kpi" style="border-top-color:#e11d48"><span>Balance Due</span><strong style="color:${balance > 0 ? '#be123c' : '#047857'}">KES ${balance.toLocaleString()}</strong></div>
  </div>
  ${comrades.length > 0 ? `<p style="font-size:11px;margin-bottom:8px;color:#92400e"><strong>Roommates / Comrades:</strong> ${comrades.map((c) => `${escapeHtml(c.name || 'Comrade')} (+KES ${(c.amount || 0).toLocaleString()}/mo)`).join(', ')}</p>` : ''}
  <table>
    <thead><tr><th>Billing Period</th><th class="num">Rent Billed</th><th class="num">FIFO Paid</th><th class="num">Month Balance</th><th style="text-align:center">Status</th></tr></thead>
    <tbody>
      ${months.length === 0 ? '<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:18px">No monthly bills recorded yet</td></tr>' : months.map((m) => `<tr><td>${escapeHtml(m.month)}${m.isVacation ? ' (Vac 50%)' : ''}</td><td class="num">KES ${(m.rent || 0).toLocaleString()}</td><td class="num" style="color:#047857">KES ${(m.paid || 0).toLocaleString()}</td><td class="num" style="color:${m.balance > 0 ? '#be123c' : '#047857'}">${m.balance > 0 ? `KES ${m.balance.toLocaleString()}` : 'Clear'}</td><td style="text-align:center;font-weight:800">${escapeHtml(m.status)}</td></tr>`).join('')}
    </tbody>
  </table>
  <div class="sig"><div>Issued By: ______________________</div><div>Tenant Acknowledgment: ______________________</div></div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
}
