/**
 * ARMS — Ultra-Premium Locations & Units ExcelJS + Print-Ready PDF Exporters
 * Features Organization Header banners (from arms_settings), KPI summary strips,
 * grouped colorful headers, generous row heights & auto-fitted wide columns.
 */

import type { OrgProfileMeta } from './exportTenantsExcel';

export interface LocationExportRow {
    no: number;
    code: string;
    name: string;
    address: string;
    description: string;
    totalUnits: number;
    occupiedUnits: number;
    vacantUnits: number;
    occupancyPct: number;
    activeTenants: number;
    monthlyRentRoll: number;
    totalArrears: number;
}

export interface UnitExportRow {
    no: number;
    code: string;
    unitName: string;
    locationName: string;
    unitType: string;
    floorNumber: string;
    monthlyRent: number;
    depositAmount: number;
    status: string;
    tillNumber: string;
    description: string;
}

export interface PaymentExportRow {
    no: number;
    dateLabel: string;
    timeLabel: string;
    tenantName: string;
    phone: string;
    locationName: string;
    unitName: string;
    periodLabel: string;
    amount: number;
    arrearsPaid: number;
    currentRentPaid: number;
    prepaymentLabel: string;
    remainingDebt: number;
    penaltyAmount: number;
    finalDebt: number;
    methodLabel: string;
    receiptCode: string;
    recordedBy: string;
}

export interface PrepaymentExportRow {
    no: number;
    receiptCode: string;
    tenantName: string;
    phone: string;
    locationName: string;
    unitName: string;
    monthlyRent: number;
    advancePaid: number;
    advanceRemaining: number;
    targetPeriod: string;
    status: string;
    currentDebt: number;
    methodLabel: string;
    paymentDateLabel: string;
    typeLabel: string;
}

export interface PenaltyExportRow {
    no: number;
    tenantName: string;
    phone: string;
    unitName: string;
    locationName: string;
    monthlyRent: number;
    rentBalance: number;
    penaltyDays: number;
    penaltyRate: string;
    totalPenalty: number;
    totalDue: number;
    overallArrears: number;
    status: string;
}

const DEFAULT_ORG_NAME = 'ARMS — APARTMENT & RENTAL MANAGEMENT SYSTEM';

function resolveOrg(org?: OrgProfileMeta) {
    const companyName = org?.companyName?.trim() || DEFAULT_ORG_NAME;
    const phone = org?.phone?.trim() || '';
    const email = org?.email?.trim() || '';
    const address = org?.address?.trim() || 'Official Property & Unit Portfolio Schedule';
    const logoUrl = org?.logoUrl?.trim() || '';
    const subline = [address, phone ? `Tel: ${phone}` : '', email ? `Email: ${email}` : '']
        .filter(Boolean)
        .join('   •   ');
    return { companyName, phone, email, address, logoUrl, subline };
}

function escapeHtml(raw: unknown): string {
    return String(raw ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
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

const medBorder = (argb = 'FF071B45') => ({
    top: { style: 'medium' as const, color: { argb } },
    left: { style: 'medium' as const, color: { argb } },
    bottom: { style: 'medium' as const, color: { argb } },
    right: { style: 'medium' as const, color: { argb } },
});

async function downloadWorkbook(wb: any, fileNamePrefix: string) {
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileNamePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates an Ultra-Premium Property Estates (.xlsx) workbook with Organization Header,
 * 4 color-coded KPI cells, dynamic column auto-sizing, spacious rows, and totals footer.
 */
export async function exportLocationsToExcel(
    rows: LocationExportRow[],
    reportTitle = 'Property Estates & Portfolio Summary',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = org.companyName;
    wb.created = new Date();

    const ws = wb.addWorksheet('Property Estates', {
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
        key: keyof LocationExportRow;
        header: string;
        minWidth: number;
        headerArgb: string;
        type: 'center' | 'text' | 'currency' | 'number' | 'percent';
    }> = [
        { key: 'no', header: '#', minWidth: 7, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'code', header: 'Estate Code', minWidth: 14, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'name', header: 'Property / Estate Name', minWidth: 28, headerArgb: 'FF5B21B6', type: 'text' },
        { key: 'address', header: 'Physical Address', minWidth: 26, headerArgb: 'FF5B21B6', type: 'text' },
        { key: 'description', header: 'Portfolio Notes', minWidth: 28, headerArgb: 'FF5B21B6', type: 'text' },
        { key: 'totalUnits', header: 'Total Units', minWidth: 14, headerArgb: 'FF1D4ED8', type: 'number' },
        { key: 'occupiedUnits', header: 'Occupied', minWidth: 13, headerArgb: 'FF1D4ED8', type: 'number' },
        { key: 'vacantUnits', header: 'Vacant Ready', minWidth: 14, headerArgb: 'FF0E7490', type: 'number' },
        { key: 'occupancyPct', header: 'Occupancy %', minWidth: 15, headerArgb: 'FF0E7490', type: 'percent' },
        { key: 'activeTenants', header: 'Active Tenants', minWidth: 15, headerArgb: 'FF059669', type: 'number' },
        { key: 'monthlyRentRoll', header: 'Monthly Rent Roll', minWidth: 22, headerArgb: 'FF059669', type: 'currency' },
        { key: 'totalArrears', header: 'Arrears Balance', minWidth: 22, headerArgb: 'FFBE123C', type: 'currency' },
    ];

    const lastCol = colLetter(COLS.length); // L
    const computedWidths = COLS.map((c) => Math.max(c.minWidth, c.header.length + 5));

    ws.mergeCells(`A1:${lastCol}1`);
    ws.getRow(1).height = 50;
    const c1 = ws.getCell('A1');
    c1.value = org.companyName.toUpperCase();
    c1.font = { name: 'Calibri', size: 20, bold: true, color: { argb: 'FFFFFFFF' } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF071B45' } };
    c1.alignment = { horizontal: 'center', vertical: 'middle' };
    c1.border = medBorder('FF071B45');

    ws.mergeCells(`A2:${lastCol}2`);
    ws.getRow(2).height = 26;
    const c2 = ws.getCell('A2');
    c2.value = org.subline;
    c2.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFE0F2FE' } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    c2.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(`A3:${lastCol}3`);
    ws.getRow(3).height = 30;
    const c3 = ws.getCell('A3');
    c3.value = reportTitle.toUpperCase();
    c3.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
    c3.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A4:F4');
    ws.mergeCells(`G4:${lastCol}4`);
    ws.getRow(4).height = 24;
    const metaFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFEFF6FF' } };
    const metaFont = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
    const m1 = ws.getCell('A4');
    m1.value = `Generated: ${new Date().toLocaleString('en-KE', { dateStyle: 'full', timeStyle: 'short' })}`;
    m1.font = metaFont;
    m1.fill = metaFill;
    m1.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    m1.border = thinBorder('FFBFDBFE');

    const m2 = ws.getCell('G4');
    m2.value = `Prepared By: ${generatedBy}   |   Estates Count: ${rows.length}`;
    m2.font = metaFont;
    m2.fill = metaFill;
    m2.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
    m2.border = thinBorder('FFBFDBFE');

    const sumUnits = rows.reduce((s, r) => s + r.totalUnits, 0);
    const sumOccupied = rows.reduce((s, r) => s + r.occupiedUnits, 0);
    const sumRent = rows.reduce((s, r) => s + r.monthlyRentRoll, 0);
    const sumArrears = rows.reduce((s, r) => s + r.totalArrears, 0);
    const occRate = sumUnits > 0 ? Math.round((sumOccupied / sumUnits) * 100) : 0;

    ws.getRow(5).height = 30;
    [
        { range: 'A5:C5', label: `ESTATES: ${rows.length} | UNITS: ${sumUnits}`, bg: 'FFDBEAFE', fg: 'FF1E40AF', bd: 'FF93C5FD' },
        { range: 'D5:F5', label: `OCCUPIED: ${sumOccupied} (${occRate}%)`, bg: 'FFEDE9FE', fg: 'FF5B21B6', bd: 'FFC4B5FD' },
        { range: 'G5:I5', label: `MONTHLY RENT ROLL: KES ${sumRent.toLocaleString()}`, bg: 'FFD1FAE5', fg: 'FF065F46', bd: 'FF6EE7B7' },
        { range: `J5:${lastCol}5`, label: `ARREARS EXPOSURE: KES ${sumArrears.toLocaleString()}`, bg: 'FFFFE4E6', fg: 'FF9F1239', bd: 'FFFDA4AF' },
    ].forEach((b) => {
        ws.mergeCells(b.range);
        const cell = ws.getCell(b.range.split(':')[0]);
        cell.value = b.label;
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: b.fg } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: b.bg } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder(b.bd);
    });

    ws.getRow(6).height = 10;

    const headRow = ws.getRow(7);
    headRow.height = 34;
    COLS.forEach((col, i) => {
        const cell = headRow.getCell(i + 1);
        cell.value = col.header.toUpperCase();
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col.headerArgb } };
        cell.alignment = {
            horizontal: col.type === 'currency' || col.type === 'number' ? 'right' : col.type === 'center' || col.type === 'percent' ? 'center' : 'left',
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

    rows.forEach((r, idx) => {
        const row = ws.getRow(8 + idx);
        row.height = 28;
        const baseBg = idx % 2 === 1 ? 'FFF8FAFF' : 'FFFFFFFF';

        COLS.forEach((col, cIdx) => {
            const cell = row.getCell(cIdx + 1);
            const val = r[col.key];
            cell.value = col.type === 'percent' ? `${val}%` : (val ?? '—');

            const strLen = col.type === 'currency' ? `KES ${Number(val || 0).toLocaleString()}`.length : String(cell.value).length;
            computedWidths[cIdx] = Math.max(computedWidths[cIdx], Math.min(48, strLen + 5));

            if (col.type === 'currency') {
                cell.numFmt = '"KES "#,##0';
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
            } else if (col.type === 'number') {
                cell.numFmt = '#,##0';
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
            } else if (col.type === 'center' || col.type === 'percent') {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else {
                cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
            }

            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
            cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' }, bold: col.key === 'name' };

            if (col.key === 'code') {
                cell.font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: 'FF5B21B6' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F3FF' } };
            } else if (col.key === 'totalArrears') {
                const owe = Number(val) || 0;
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: owe > 0 ? 'FFFFF1F2' : 'FFECFDF5' } };
                cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: owe > 0 ? 'FFBE123C' : 'FF047857' } };
            } else if (col.key === 'monthlyRentRoll') {
                cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF047857' } };
            }

            cell.border = thinBorder('FFE2E8F0');
        });
    });

    const tIdx = 8 + rows.length;
    const tRow = ws.getRow(tIdx);
    tRow.height = 32;
    const totMap: Partial<Record<keyof LocationExportRow, number | string>> = {
        name: `GRAND TOTALS (${rows.length} ESTATES)`,
        totalUnits: sumUnits,
        occupiedUnits: sumOccupied,
        vacantUnits: rows.reduce((s, r) => s + r.vacantUnits, 0),
        occupancyPct: `${occRate}%` as any,
        activeTenants: rows.reduce((s, r) => s + r.activeTenants, 0),
        monthlyRentRoll: sumRent,
        totalArrears: sumArrears,
    };

    COLS.forEach((col, cIdx) => {
        const cell = tRow.getCell(cIdx + 1);
        const val = totMap[col.key] ?? '';
        cell.value = val;
        if (col.type === 'currency' && typeof val === 'number') cell.numFmt = '"KES "#,##0';
        cell.alignment = {
            horizontal: col.type === 'currency' || col.type === 'number' ? 'right' : col.key === 'name' ? 'left' : 'center',
            vertical: 'middle',
            indent: col.key === 'name' ? 1 : 0,
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
        cell.font = {
            name: 'Calibri',
            size: 10.5,
            bold: true,
            color: { argb: col.key === 'totalArrears' ? 'FFFCD34D' : 'FFFFFFFF' },
        };
        cell.border = medBorder('FF071B45');
    });

    COLS.forEach((_, i) => {
        ws.getColumn(i + 1).width = computedWidths[i];
    });
    ws.autoFilter = { from: { row: 7, column: 1 }, to: { row: 7 + Math.max(rows.length, 1), column: COLS.length } };
    await downloadWorkbook(wb, 'ARMS_Locations_Portfolio');
}

/**
 * Generates an Ultra-Premium Units & M-Pesa Till Inventory (.xlsx) workbook with Organization Header.
 */
export async function exportUnitsToExcel(
    rows: UnitExportRow[],
    reportTitle = 'Units Inventory, Rental Rates & Till Matrix',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = org.companyName;
    wb.created = new Date();

    const ws = wb.addWorksheet('Units Inventory Matrix', {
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
        key: keyof UnitExportRow;
        header: string;
        minWidth: number;
        headerArgb: string;
        type: 'center' | 'text' | 'currency';
    }> = [
        { key: 'no', header: '#', minWidth: 7, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'code', header: 'Unit Code', minWidth: 14, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'unitName', header: 'Unit / Room Name', minWidth: 24, headerArgb: 'FF5B21B6', type: 'text' },
        { key: 'locationName', header: 'Estate / Property', minWidth: 24, headerArgb: 'FF5B21B6', type: 'text' },
        { key: 'unitType', header: 'Category / Type', minWidth: 18, headerArgb: 'FF1D4ED8', type: 'text' },
        { key: 'floorNumber', header: 'Floor / Wing', minWidth: 16, headerArgb: 'FF1D4ED8', type: 'center' },
        { key: 'monthlyRent', header: 'Monthly Rent', minWidth: 20, headerArgb: 'FF0E7490', type: 'currency' },
        { key: 'depositAmount', header: 'Standard Deposit', minWidth: 20, headerArgb: 'FF0E7490', type: 'currency' },
        { key: 'tillNumber', header: 'M-Pesa Till Config', minWidth: 20, headerArgb: 'FF059669', type: 'center' },
        { key: 'status', header: 'Occupancy Status', minWidth: 16, headerArgb: 'FF9F1239', type: 'center' },
        { key: 'description', header: 'Unit Notes', minWidth: 28, headerArgb: 'FF0F172A', type: 'text' },
    ];

    const lastCol = colLetter(COLS.length); // K
    const computedWidths = COLS.map((c) => Math.max(c.minWidth, c.header.length + 5));

    ws.mergeCells(`A1:${lastCol}1`);
    ws.getRow(1).height = 50;
    const c1 = ws.getCell('A1');
    c1.value = org.companyName.toUpperCase();
    c1.font = { name: 'Calibri', size: 20, bold: true, color: { argb: 'FFFFFFFF' } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF071B45' } };
    c1.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(`A2:${lastCol}2`);
    ws.getRow(2).height = 26;
    const c2 = ws.getCell('A2');
    c2.value = org.subline;
    c2.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFE0F2FE' } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    c2.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(`A3:${lastCol}3`);
    ws.getRow(3).height = 30;
    const c3 = ws.getCell('A3');
    c3.value = reportTitle.toUpperCase();
    c3.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
    c3.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A4:E4');
    ws.mergeCells(`F4:${lastCol}4`);
    ws.getRow(4).height = 24;
    const metaFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFEFF6FF' } };
    const metaFont = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
    ws.getCell('A4').value = `Generated: ${new Date().toLocaleString('en-KE', { dateStyle: 'full', timeStyle: 'short' })}`;
    ws.getCell('A4').font = metaFont;
    ws.getCell('A4').fill = metaFill;
    ws.getCell('A4').alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

    ws.getCell('F4').value = `Prepared By: ${generatedBy}   |   Units Count: ${rows.length}`;
    ws.getCell('F4').font = metaFont;
    ws.getCell('F4').fill = metaFill;
    ws.getCell('F4').alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };

    const occupied = rows.filter((r) => r.status === 'Occupied').length;
    const vacant = rows.filter((r) => r.status !== 'Occupied').length;
    const sumRent = rows.reduce((s, r) => s + r.monthlyRent, 0);
    const sumDeposit = rows.reduce((s, r) => s + r.depositAmount, 0);

    ws.getRow(5).height = 30;
    [
        { range: 'A5:C5', label: `TOTAL UNITS: ${rows.length} (OCCUPIED: ${occupied})`, bg: 'FFDBEAFE', fg: 'FF1E40AF', bd: 'FF93C5FD' },
        { range: 'D5:F5', label: `VACANT READY: ${vacant}`, bg: 'FFFEF3C7', fg: 'FF92400E', bd: 'FFFCD34D' },
        { range: 'G5:I5', label: `MONTHLY CAPACITY: KES ${sumRent.toLocaleString()}`, bg: 'FFD1FAE5', fg: 'FF065F46', bd: 'FF6EE7B7' },
        { range: `J5:${lastCol}5`, label: `DEPOSIT CAPACITY: KES ${sumDeposit.toLocaleString()}`, bg: 'FFEDE9FE', fg: 'FF5B21B6', bd: 'FFC4B5FD' },
    ].forEach((b) => {
        ws.mergeCells(b.range);
        const cell = ws.getCell(b.range.split(':')[0]);
        cell.value = b.label;
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: b.fg } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: b.bg } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder(b.bd);
    });

    ws.getRow(6).height = 10;

    const headRow = ws.getRow(7);
    headRow.height = 34;
    COLS.forEach((col, i) => {
        const cell = headRow.getCell(i + 1);
        cell.value = col.header.toUpperCase();
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col.headerArgb } };
        cell.alignment = { horizontal: col.type === 'currency' ? 'right' : col.type === 'center' ? 'center' : 'left', vertical: 'middle', wrapText: true };
        cell.border = medBorder('FF071B45');
    });

    rows.forEach((r, idx) => {
        const row = ws.getRow(8 + idx);
        row.height = 28;
        const baseBg = idx % 2 === 1 ? 'FFF8FAFF' : 'FFFFFFFF';

        COLS.forEach((col, cIdx) => {
            const cell = row.getCell(cIdx + 1);
            const val = r[col.key];
            cell.value = val === '' || val === undefined || val === null ? '—' : val;

            const strLen = col.type === 'currency' ? `KES ${Number(val || 0).toLocaleString()}`.length : String(cell.value).length;
            computedWidths[cIdx] = Math.max(computedWidths[cIdx], Math.min(48, strLen + 5));

            if (col.type === 'currency') {
                cell.numFmt = '"KES "#,##0';
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
            } else if (col.type === 'center') {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else {
                cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
            }

            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
            cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' }, bold: col.key === 'unitName' };

            if (col.key === 'code') {
                cell.font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: 'FF5B21B6' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F3FF' } };
            } else if (col.key === 'status') {
                const occ = r.status === 'Occupied';
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: occ ? 'FFECFDF5' : 'FFFEF3C7' } };
                cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: occ ? 'FF047857' : 'FF92400E' } };
            } else if (col.key === 'monthlyRent') {
                cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF047857' } };
            } else if (col.key === 'tillNumber') {
                const hasTill = r.tillNumber && !r.tillNumber.includes('Not');
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hasTill ? 'FFECFDF5' : 'FFFFF1F2' } };
                cell.font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: hasTill ? 'FF047857' : 'FFBE123C' } };
            }

            cell.border = thinBorder('FFE2E8F0');
        });
    });

    const tRow = ws.getRow(8 + rows.length);
    tRow.height = 32;
    const totMap: Partial<Record<keyof UnitExportRow, number | string>> = {
        unitName: `GRAND TOTALS (${rows.length} UNITS)`,
        monthlyRent: sumRent,
        depositAmount: sumDeposit,
        status: `${occupied} Occupied · ${vacant} Vacant`,
    };
    COLS.forEach((col, cIdx) => {
        const cell = tRow.getCell(cIdx + 1);
        const val = totMap[col.key] ?? '';
        cell.value = val;
        if (col.type === 'currency' && typeof val === 'number') cell.numFmt = '"KES "#,##0';
        cell.alignment = {
            horizontal: col.type === 'currency' ? 'right' : col.key === 'unitName' ? 'left' : 'center',
            vertical: 'middle',
            indent: col.key === 'unitName' ? 1 : 0,
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: col.key === 'monthlyRent' ? 'FFA7F3D0' : 'FFFFFFFF' } };
        cell.border = medBorder('FF071B45');
    });

    COLS.forEach((_, i) => {
        ws.getColumn(i + 1).width = computedWidths[i];
    });
    ws.autoFilter = { from: { row: 7, column: 1 }, to: { row: 7 + Math.max(rows.length, 1), column: COLS.length } };
    await downloadWorkbook(wb, 'ARMS_Units_Inventory_Matrix');
}

function renderPortfolioPdfWindow(params: {
    org: ReturnType<typeof resolveOrg>;
    reportTitle: string;
    generatedBy: string;
    recordCountLabel: string;
    kpis: Array<{ label: string; value: string; tone: 'blue' | 'purple' | 'emerald' | 'amber' | 'rose' }>;
    bandHeaders: Array<{ label: string; colSpan: number; cls: string; align: 'left' | 'center' }>;
    colHeaders: Array<{ label: string; align: 'left' | 'center' | 'right' }>;
    bodyRowsHtml: string;
    totalsRowHtml: string;
}) {
    const win = window.open('', '_blank');
    if (!win) return;
    const { org, reportTitle, generatedBy, recordCountLabel, kpis, bandHeaders, colHeaders, bodyRowsHtml, totalsRowHtml } = params;

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(org.companyName)} — ${escapeHtml(reportTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Inter', 'Segoe UI', system-ui, sans-serif; }
    body { padding: 24px; color: #0f172a; background: #fff; }
    .toolbar { display: flex; justify-content: flex-end; margin-bottom: 14px; }
    .btn { background: linear-gradient(135deg, #071b45, #4f46e5, #059669); color: #fff; border: none; padding: 10px 22px; border-radius: 999px; font-weight: 800; cursor: pointer; font-size: 12px; }
    .header { background: linear-gradient(125deg, #071b45 0%, #1d4ed8 55%, #059669 100%); color: #fff; padding: 20px 24px; border-radius: 16px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
    .org-left { display: flex; align-items: center; gap: 14px; }
    .org-logo { width: 52px; height: 52px; border-radius: 12px; object-fit: cover; border: 1px solid rgba(255,255,255,0.3); }
    .org-name { font-size: 19px; font-weight: 900; letter-spacing: 0.04em; }
    .org-sub { font-size: 10.5px; color: #bae6fd; margin-top: 3px; }
    .right { text-align: right; }
    .r-title { font-size: 13px; font-weight: 900; color: #a7f3d0; text-transform: uppercase; }
    .r-meta { font-size: 10.5px; color: #e0e7ff; margin-top: 4px; }
    .kpis { display: grid; grid-template-columns: repeat(${kpis.length}, 1fr); gap: 10px; margin-bottom: 14px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; background: #f8fafc; }
    .kpi.blue { border-top: 3px solid #2563eb; } .kpi.purple { border-top: 3px solid #7c3aed; }
    .kpi.emerald { border-top: 3px solid #059669; } .kpi.amber { border-top: 3px solid #d97706; } .kpi.rose { border-top: 3px solid #e11d48; }
    .kpi span { display: block; font-size: 9px; font-weight: 800; color: #64748b; text-transform: uppercase; }
    .kpi strong { display: block; font-size: 14px; font-weight: 900; color: #0f172a; margin-top: 3px; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; border: 1px solid #cbd5e1; }
    .b-dark { background: #0f172a; color: #fff; } .b-purple { background: #5b21b6; color: #fff; }
    .b-blue { background: #1d4ed8; color: #fff; } .b-emerald { background: #047857; color: #fff; } .b-rose { background: #9f1239; color: #fff; }
    thead tr.band th { padding: 7px 8px; font-size: 9px; font-weight: 900; text-transform: uppercase; border: 1px solid rgba(255,255,255,0.2); }
    thead tr.cols th { background: #f1f5f9; color: #1e293b; padding: 8px; font-size: 9.5px; font-weight: 800; text-transform: uppercase; border: 1px solid #cbd5e1; }
    tbody td { padding: 7px 8px; border: 1px solid #e2e8f0; }
    tbody tr:nth-child(even) { background: #f8faff; }
    tfoot td { background: #1e1b4b; color: #fff; font-weight: 900; padding: 9px 8px; font-size: 11px; border: 1px solid #312e81; }
    .text-left { text-align: left; } .text-center { text-align: center; } .text-right { text-align: right; font-family: ui-monospace, monospace; }
    .sig { display: grid; grid-template-columns: repeat(3, 1fr); gap: 28px; margin-top: 28px; font-size: 10.5px; font-weight: 700; color: #475569; text-align: center; }
    .sig div { border-top: 1px dashed #94a3b8; padding-top: 8px; }
    @media print { body { padding: 0; } .toolbar { display: none; } * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } }
  </style>
</head>
<body>
  <div class="toolbar"><button class="btn" onclick="window.print()">Print / Save Ultra-Premium PDF</button></div>
  <div class="header">
    <div class="org-left">
      ${org.logoUrl ? `<img src="${escapeHtml(org.logoUrl)}" class="org-logo" alt="Logo" />` : ''}
      <div><div class="org-name">${escapeHtml(org.companyName)}</div><div class="org-sub">${escapeHtml(org.subline)}</div></div>
    </div>
    <div class="right">
      <div class="r-title">${escapeHtml(reportTitle)}</div>
      <div class="r-meta">Prepared by ${escapeHtml(generatedBy)} &nbsp;•&nbsp; ${new Date().toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })} &nbsp;•&nbsp; ${escapeHtml(recordCountLabel)}</div>
    </div>
  </div>
  <div class="kpis">
    ${kpis.map((k) => `<div class="kpi ${k.tone}"><span>${escapeHtml(k.label)}</span><strong>${escapeHtml(k.value)}</strong></div>`).join('')}
  </div>
  <table>
    <thead>
      <tr class="band">${bandHeaders.map((b) => `<th colspan="${b.colSpan}" class="${b.cls} text-${b.align}">${b.label}</th>`).join('')}</tr>
      <tr class="cols">${colHeaders.map((c) => `<th class="text-${c.align}">${c.label}</th>`).join('')}</tr>
    </thead>
    <tbody>${bodyRowsHtml}</tbody>
    <tfoot>${totalsRowHtml}</tfoot>
  </table>
  <div class="sig"><div>Prepared By: ${escapeHtml(generatedBy)}</div><div>Verified By (Manager): ___________________</div><div>Approved By (Director): ___________________</div></div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
}

export function exportLocationsToPDF(
    rows: LocationExportRow[],
    reportTitle = 'Property Estates & Portfolio Summary',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const sumUnits = rows.reduce((s, r) => s + r.totalUnits, 0);
    const sumOcc = rows.reduce((s, r) => s + r.occupiedUnits, 0);
    const sumVac = rows.reduce((s, r) => s + r.vacantUnits, 0);
    const sumRent = rows.reduce((s, r) => s + r.monthlyRentRoll, 0);
    const sumArrears = rows.reduce((s, r) => s + r.totalArrears, 0);
    const occRate = sumUnits > 0 ? Math.round((sumOcc / sumUnits) * 100) : 0;

    renderPortfolioPdfWindow({
        org,
        reportTitle,
        generatedBy,
        recordCountLabel: `${rows.length} Estates`,
        kpis: [
            { label: 'Estates in Scope', value: `${rows.length} Properties`, tone: 'blue' },
            { label: 'Units Occupied', value: `${sumOcc} / ${sumUnits} (${occRate}%)`, tone: 'emerald' },
            { label: 'Vacant Ready', value: `${sumVac} Units`, tone: 'amber' },
            { label: 'Monthly Rent Roll', value: `KES ${sumRent.toLocaleString()}`, tone: 'purple' },
            { label: 'Arrears Balance', value: `KES ${sumArrears.toLocaleString()}`, tone: 'rose' },
        ],
        bandHeaders: [
            { label: 'Estate Identity', colSpan: 4, cls: 'b-dark', align: 'left' },
            { label: 'Unit Occupancy', colSpan: 4, cls: 'b-blue', align: 'center' },
            { label: 'Monthly Revenue & Arrears', colSpan: 3, cls: 'b-rose', align: 'center' },
        ],
        colHeaders: [
            { label: '#', align: 'center' },
            { label: 'Code', align: 'center' },
            { label: 'Estate Name', align: 'left' },
            { label: 'Address', align: 'left' },
            { label: 'Units', align: 'right' },
            { label: 'Occupied', align: 'right' },
            { label: 'Vacant', align: 'right' },
            { label: 'Occ %', align: 'center' },
            { label: 'Tenants', align: 'right' },
            { label: 'Rent Roll', align: 'right' },
            { label: 'Arrears', align: 'right' },
        ],
        bodyRowsHtml: rows
            .map(
                (r) => `<tr>
          <td class="text-center">${r.no}</td>
          <td class="text-center" style="font-family:monospace;font-weight:800;color:#5b21b6">${escapeHtml(r.code)}</td>
          <td class="text-left" style="font-weight:800">${escapeHtml(r.name)}</td>
          <td class="text-left">${escapeHtml(r.address || '—')}</td>
          <td class="text-right">${r.totalUnits}</td>
          <td class="text-right">${r.occupiedUnits}</td>
          <td class="text-right">${r.vacantUnits}</td>
          <td class="text-center" style="font-weight:800">${r.occupancyPct}%</td>
          <td class="text-right">${r.activeTenants}</td>
          <td class="text-right" style="color:#047857;font-weight:700">KES ${r.monthlyRentRoll.toLocaleString()}</td>
          <td class="text-right" style="color:${r.totalArrears > 0 ? '#be123c' : '#047857'};font-weight:800">KES ${r.totalArrears.toLocaleString()}</td>
        </tr>`
            )
            .join(''),
        totalsRowHtml: `<tr>
          <td colspan="4" class="text-right">PORTFOLIO TOTALS (${rows.length} ESTATES):</td>
          <td class="text-right">${sumUnits}</td>
          <td class="text-right">${sumOcc}</td>
          <td class="text-right">${sumVac}</td>
          <td class="text-center">${occRate}%</td>
          <td class="text-right">${rows.reduce((s, r) => s + r.activeTenants, 0)}</td>
          <td class="text-right">KES ${sumRent.toLocaleString()}</td>
          <td class="text-right" style="color:#fcd34d">KES ${sumArrears.toLocaleString()}</td>
        </tr>`,
    });
}

export function exportUnitsToPDF(
    rows: UnitExportRow[],
    reportTitle = 'Units Inventory, Rental Rates & Till Matrix',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const occupied = rows.filter((r) => r.status === 'Occupied').length;
    const vacant = rows.length - occupied;
    const sumRent = rows.reduce((s, r) => s + r.monthlyRent, 0);
    const sumDeposit = rows.reduce((s, r) => s + r.depositAmount, 0);
    const tillsCount = rows.filter((r) => r.tillNumber && !r.tillNumber.includes('Not')).length;

    renderPortfolioPdfWindow({
        org,
        reportTitle,
        generatedBy,
        recordCountLabel: `${rows.length} Units`,
        kpis: [
            { label: 'Units in Schedule', value: `${rows.length} Rooms`, tone: 'blue' },
            { label: 'Occupied / Vacant', value: `${occupied} Occ · ${vacant} Vac`, tone: 'emerald' },
            { label: 'Tills Configured', value: `${tillsCount} / ${rows.length}`, tone: 'purple' },
            { label: 'Monthly Rent Roll', value: `KES ${sumRent.toLocaleString()}`, tone: 'amber' },
            { label: 'Deposit Capacity', value: `KES ${sumDeposit.toLocaleString()}`, tone: 'rose' },
        ],
        bandHeaders: [
            { label: 'Unit Identity', colSpan: 3, cls: 'b-dark', align: 'left' },
            { label: 'Estate, Type & Floor', colSpan: 3, cls: 'b-purple', align: 'center' },
            { label: 'Rent, Deposit & Till', colSpan: 4, cls: 'b-blue', align: 'center' },
        ],
        colHeaders: [
            { label: '#', align: 'center' },
            { label: 'Code', align: 'center' },
            { label: 'Unit Name', align: 'left' },
            { label: 'Estate', align: 'left' },
            { label: 'Type', align: 'left' },
            { label: 'Floor', align: 'center' },
            { label: 'Monthly Rent', align: 'right' },
            { label: 'Deposit', align: 'right' },
            { label: 'M-Pesa Till', align: 'center' },
            { label: 'Status', align: 'center' },
        ],
        bodyRowsHtml: rows
            .map(
                (r) => `<tr>
          <td class="text-center">${r.no}</td>
          <td class="text-center" style="font-family:monospace;font-weight:800;color:#5b21b6">${escapeHtml(r.code)}</td>
          <td class="text-left" style="font-weight:800">${escapeHtml(r.unitName)}</td>
          <td class="text-left">${escapeHtml(r.locationName)}</td>
          <td class="text-left">${escapeHtml(r.unitType)}</td>
          <td class="text-center">${escapeHtml(r.floorNumber || '—')}</td>
          <td class="text-right" style="color:#047857;font-weight:700">KES ${r.monthlyRent.toLocaleString()}</td>
          <td class="text-right">KES ${r.depositAmount.toLocaleString()}</td>
          <td class="text-center" style="font-family:monospace;font-weight:700">${escapeHtml(r.tillNumber)}</td>
          <td class="text-center" style="font-weight:800;color:${r.status === 'Occupied' ? '#047857' : '#b45309'}">${escapeHtml(r.status)}</td>
        </tr>`
            )
            .join(''),
        totalsRowHtml: `<tr>
          <td colspan="6" class="text-right">PORTFOLIO CAPACITY (${rows.length} UNITS):</td>
          <td class="text-right" style="color:#a7f3d0">KES ${sumRent.toLocaleString()}</td>
          <td class="text-right">KES ${sumDeposit.toLocaleString()}</td>
          <td class="text-center">${tillsCount} Tills</td>
          <td class="text-center">${occupied} Occ</td>
        </tr>`,
    });
}

/**
 * Generates an Ultra-Premium Payments & FIFO Settlement (.xlsx) workbook with Organization Header,
 * KPI summary banner, auto-fitted columns, generous row heights, and grand totals row.
 */
export async function exportPaymentsToExcel(
    rows: PaymentExportRow[],
    reportTitle = 'Rent Collections & FIFO Reconciliation Ledger',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = org.companyName;
    wb.created = new Date();

    const ws = wb.addWorksheet('Payments Ledger', {
        pageSetup: {
            orientation: 'landscape',
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
            margins: { left: 0.35, right: 0.35, top: 0.55, bottom: 0.55, header: 0.25, footer: 0.25 },
        },
        views: [{ state: 'frozen', xSplit: 0, ySplit: 7 }],
    });

    const COLS: Array<{
        key: keyof PaymentExportRow;
        header: string;
        minWidth: number;
        headerArgb: string;
        type: 'center' | 'text' | 'currency';
    }> = [
        { key: 'no', header: '#', minWidth: 6, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'dateLabel', header: 'Date', minWidth: 13, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'timeLabel', header: 'Time', minWidth: 12, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'tenantName', header: 'Tenant Name', minWidth: 26, headerArgb: 'FF5B21B6', type: 'text' },
        { key: 'phone', header: 'Phone', minWidth: 15, headerArgb: 'FF5B21B6', type: 'center' },
        { key: 'locationName', header: 'Estate / Location', minWidth: 20, headerArgb: 'FF1D4ED8', type: 'text' },
        { key: 'unitName', header: 'Unit / Room', minWidth: 14, headerArgb: 'FF1D4ED8', type: 'center' },
        { key: 'periodLabel', header: 'Billing Period', minWidth: 16, headerArgb: 'FF1D4ED8', type: 'center' },
        { key: 'amount', header: 'Total Paid', minWidth: 18, headerArgb: 'FF047857', type: 'currency' },
        { key: 'arrearsPaid', header: 'Arrears Cleared', minWidth: 18, headerArgb: 'FFC2410C', type: 'currency' },
        { key: 'currentRentPaid', header: 'Current Rent', minWidth: 18, headerArgb: 'FF0369A1', type: 'currency' },
        { key: 'prepaymentLabel', header: 'Advance / Credit', minWidth: 20, headerArgb: 'FF0F766E', type: 'center' },
        { key: 'remainingDebt', header: 'Rem. Rent Debt', minWidth: 17, headerArgb: 'FF9F1239', type: 'currency' },
        { key: 'penaltyAmount', header: 'Late Penalty', minWidth: 16, headerArgb: 'FF9F1239', type: 'currency' },
        { key: 'finalDebt', header: 'Final Balance', minWidth: 17, headerArgb: 'FFB45309', type: 'currency' },
        { key: 'methodLabel', header: 'Channel', minWidth: 16, headerArgb: 'FF047857', type: 'center' },
        { key: 'receiptCode', header: 'Receipt / Ref', minWidth: 18, headerArgb: 'FF334155', type: 'center' },
        { key: 'recordedBy', header: 'Recorded By', minWidth: 18, headerArgb: 'FF334155', type: 'text' },
    ];

    const lastCol = colLetter(COLS.length); // R
    const computedWidths = COLS.map((c) => Math.max(c.minWidth, c.header.length + 4));

    ws.mergeCells(`A1:${lastCol}1`);
    ws.getRow(1).height = 50;
    const c1 = ws.getCell('A1');
    c1.value = org.companyName.toUpperCase();
    c1.font = { name: 'Calibri', size: 20, bold: true, color: { argb: 'FFFFFFFF' } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF071B45' } };
    c1.alignment = { horizontal: 'center', vertical: 'middle' };
    c1.border = medBorder('FF071B45');

    ws.mergeCells(`A2:${lastCol}2`);
    ws.getRow(2).height = 26;
    const c2 = ws.getCell('A2');
    c2.value = org.subline;
    c2.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFE0F2FE' } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    c2.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(`A3:${lastCol}3`);
    ws.getRow(3).height = 30;
    const c3 = ws.getCell('A3');
    c3.value = reportTitle.toUpperCase();
    c3.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
    c3.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A4:I4');
    ws.mergeCells(`J4:${lastCol}4`);
    ws.getRow(4).height = 24;
    const metaFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFEFF6FF' } };
    const metaFont = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
    const m1 = ws.getCell('A4');
    m1.value = `Generated: ${new Date().toLocaleString('en-KE', { dateStyle: 'full', timeStyle: 'short' })}`;
    m1.font = metaFont;
    m1.fill = metaFill;
    m1.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    m1.border = thinBorder('FFBFDBFE');

    const m2 = ws.getCell('J4');
    m2.value = `Prepared By: ${generatedBy}   |   Payments in Scope: ${rows.length}`;
    m2.font = metaFont;
    m2.fill = metaFill;
    m2.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
    m2.border = thinBorder('FFBFDBFE');

    const sumPaid = rows.reduce((s, r) => s + r.amount, 0);
    const sumArrears = rows.reduce((s, r) => s + r.arrearsPaid, 0);
    const sumCurrent = rows.reduce((s, r) => s + r.currentRentPaid, 0);
    const sumKcb = rows
        .filter((r) => r.methodLabel.toLowerCase().includes('kcb') || r.methodLabel.toLowerCase().includes('stk'))
        .reduce((s, r) => s + r.amount, 0);

    ws.getRow(5).height = 30;
    [
        { range: 'A5:E5', label: `RECORDS: ${rows.length} | TOTAL COLLECTED: KES ${sumPaid.toLocaleString()}`, bg: 'FFD1FAE5', fg: 'FF065F46', bd: 'FF6EE7B7' },
        { range: 'F5:I5', label: `CURRENT RENT: KES ${sumCurrent.toLocaleString()}`, bg: 'FFDBEAFE', fg: 'FF1E40AF', bd: 'FF93C5FD' },
        { range: 'J5:M5', label: `ARREARS CLEARED: KES ${sumArrears.toLocaleString()}`, bg: 'FFFFEDD5', fg: 'FF9A3412', bd: 'FFFDBA74' },
        { range: `N5:${lastCol}5`, label: `KCB DIGITAL STK: KES ${sumKcb.toLocaleString()}`, bg: 'FFEDE9FE', fg: 'FF5B21B6', bd: 'FFC4B5FD' },
    ].forEach((b) => {
        ws.mergeCells(b.range);
        const cell = ws.getCell(b.range.split(':')[0]);
        cell.value = b.label;
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: b.fg } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: b.bg } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder(b.bd);
    });

    ws.getRow(6).height = 10;

    const headRow = ws.getRow(7);
    headRow.height = 34;
    COLS.forEach((col, i) => {
        const cell = headRow.getCell(i + 1);
        cell.value = col.header.toUpperCase();
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col.headerArgb } };
        cell.alignment = {
            horizontal: col.type === 'currency' ? 'right' : col.type === 'center' ? 'center' : 'left',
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

    rows.forEach((r, idx) => {
        const row = ws.getRow(8 + idx);
        row.height = 28;
        const baseBg = idx % 2 === 1 ? 'FFF8FAFF' : 'FFFFFFFF';

        COLS.forEach((col, cIdx) => {
            const cell = row.getCell(cIdx + 1);
            const val = r[col.key];
            cell.value = col.type === 'currency' ? Number(val || 0) : (val || '—');

            const strLen = col.type === 'currency'
                ? `KES ${Number(val || 0).toLocaleString()}`.length
                : String(cell.value).length;
            computedWidths[cIdx] = Math.max(computedWidths[cIdx], Math.min(44, strLen + 4));

            if (col.type === 'currency') {
                cell.numFmt = '"KES "#,##0';
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
            } else if (col.type === 'center') {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else {
                cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
            }

            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
            cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' }, bold: col.key === 'tenantName' };

            if (col.key === 'amount') {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
                cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF047857' } };
            } else if (col.key === 'arrearsPaid' && Number(val) > 0) {
                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFC2410C' } };
            } else if (col.key === 'currentRentPaid' && Number(val) > 0) {
                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1D4ED8' } };
            } else if (col.key === 'finalDebt') {
                const owe = Number(val) || 0;
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: owe > 0 ? 'FFFFF1F2' : 'FFECFDF5' } };
                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: owe > 0 ? 'FFBE123C' : 'FF047857' } };
            } else if (col.key === 'receiptCode') {
                cell.font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: 'FF334155' } };
            }

            cell.border = thinBorder('FFE2E8F0');
        });
    });

    const tIdx = 8 + rows.length;
    const tRow = ws.getRow(tIdx);
    tRow.height = 32;
    const totMap: Partial<Record<keyof PaymentExportRow, number | string>> = {
        tenantName: `GRAND TOTALS (${rows.length} PAYMENTS)`,
        amount: sumPaid,
        arrearsPaid: sumArrears,
        currentRentPaid: sumCurrent,
    };

    COLS.forEach((col, cIdx) => {
        const cell = tRow.getCell(cIdx + 1);
        const val = totMap[col.key] ?? '';
        cell.value = val;
        if (col.type === 'currency' && typeof val === 'number') cell.numFmt = '"KES "#,##0';
        cell.alignment = {
            horizontal: col.type === 'currency' ? 'right' : col.key === 'tenantName' ? 'left' : 'center',
            vertical: 'middle',
            indent: col.key === 'tenantName' ? 1 : 0,
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
        cell.font = {
            name: 'Calibri',
            size: 10.5,
            bold: true,
            color: { argb: col.key === 'amount' ? 'FFA7F3D0' : 'FFFFFFFF' },
        };
        cell.border = medBorder('FF071B45');
    });

    COLS.forEach((_, i) => {
        ws.getColumn(i + 1).width = computedWidths[i];
    });
    ws.autoFilter = { from: { row: 7, column: 1 }, to: { row: 7 + Math.max(rows.length, 1), column: COLS.length } };
    await downloadWorkbook(wb, 'ARMS_Payments_Ledger');
}

/**
 * Opens an A4 Landscape print-ready Payments & FIFO Settlement PDF with Organization Header.
 */
export function exportPaymentsToPDF(
    rows: PaymentExportRow[],
    reportTitle = 'Rent Collections & FIFO Reconciliation Ledger',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const sumPaid = rows.reduce((s, r) => s + r.amount, 0);
    const sumArrears = rows.reduce((s, r) => s + r.arrearsPaid, 0);
    const sumCurrent = rows.reduce((s, r) => s + r.currentRentPaid, 0);
    const sumKcb = rows
        .filter((r) => r.methodLabel.toLowerCase().includes('kcb') || r.methodLabel.toLowerCase().includes('stk'))
        .reduce((s, r) => s + r.amount, 0);

    renderPortfolioPdfWindow({
        org,
        reportTitle,
        generatedBy,
        recordCountLabel: `${rows.length} Payments`,
        kpis: [
            { label: 'Records in Scope', value: `${rows.length} Txns`, tone: 'blue' },
            { label: 'Total Collected', value: `KES ${sumPaid.toLocaleString()}`, tone: 'emerald' },
            { label: 'Current Rent', value: `KES ${sumCurrent.toLocaleString()}`, tone: 'purple' },
            { label: 'Arrears Cleared', value: `KES ${sumArrears.toLocaleString()}`, tone: 'amber' },
            { label: 'KCB STK Digital', value: `KES ${sumKcb.toLocaleString()}`, tone: 'rose' },
        ],
        bandHeaders: [
            { label: 'Timestamp & Tenant Folio', colSpan: 3, cls: 'b-dark', align: 'left' },
            { label: 'Estate, Unit & Period', colSpan: 3, cls: 'b-blue', align: 'center' },
            { label: 'FIFO Settlement (KES)', colSpan: 4, cls: 'b-emerald', align: 'center' },
            { label: 'Balance, Channel & Audit', colSpan: 4, cls: 'b-rose', align: 'center' },
        ],
        colHeaders: [
            { label: '#', align: 'center' },
            { label: 'Date / Time', align: 'left' },
            { label: 'Tenant', align: 'left' },
            { label: 'Estate / Unit', align: 'left' },
            { label: 'Period', align: 'center' },
            { label: 'Prepay', align: 'center' },
            { label: 'Total Paid', align: 'right' },
            { label: 'Arrears Paid', align: 'right' },
            { label: 'Current Rent', align: 'right' },
            { label: 'Penalty', align: 'right' },
            { label: 'Final Debt', align: 'right' },
            { label: 'Channel', align: 'center' },
            { label: 'Receipt / Ref', align: 'center' },
            { label: 'By', align: 'left' },
        ],
        bodyRowsHtml: rows
            .map(
                (r) => `<tr>
          <td class="text-center">${r.no}</td>
          <td class="text-left">${escapeHtml(r.dateLabel)} <span style="color:#64748b;font-size:9px">${escapeHtml(r.timeLabel)}</span></td>
          <td class="text-left" style="font-weight:800">${escapeHtml(r.tenantName)}<div style="font-size:8.5px;color:#64748b">${escapeHtml(r.phone || '—')}</div></td>
          <td class="text-left">${escapeHtml(r.locationName)} <span style="color:#4338ca;font-weight:700">(${escapeHtml(r.unitName)})</span></td>
          <td class="text-center" style="font-weight:700">${escapeHtml(r.periodLabel)}</td>
          <td class="text-center" style="font-size:9px;color:#0f766e">${escapeHtml(r.prepaymentLabel || '—')}</td>
          <td class="text-right" style="color:#047857;font-weight:900">KES ${r.amount.toLocaleString()}</td>
          <td class="text-right" style="color:#c2410c;font-weight:700">${r.arrearsPaid > 0 ? `KES ${r.arrearsPaid.toLocaleString()}` : '—'}</td>
          <td class="text-right" style="color:#1d4ed8;font-weight:700">${r.currentRentPaid > 0 ? `KES ${r.currentRentPaid.toLocaleString()}` : '—'}</td>
          <td class="text-right" style="color:${r.penaltyAmount > 0 ? '#be123c' : '#64748b'}">${r.penaltyAmount > 0 ? `KES ${r.penaltyAmount.toLocaleString()}` : '—'}</td>
          <td class="text-right" style="color:${r.finalDebt > 0 ? '#be123c' : '#047857'};font-weight:800">${r.finalDebt > 0 ? `KES ${r.finalDebt.toLocaleString()}` : 'Settled'}</td>
          <td class="text-center" style="font-weight:700">${escapeHtml(r.methodLabel)}</td>
          <td class="text-center" style="font-family:monospace;font-weight:700">${escapeHtml(r.receiptCode || '—')}</td>
          <td class="text-left" style="font-size:9px">${escapeHtml(r.recordedBy || '—')}</td>
        </tr>`
            )
            .join(''),
        totalsRowHtml: `<tr>
          <td colspan="6" class="text-right">LEDGER TOTALS (${rows.length} PAYMENTS):</td>
          <td class="text-right" style="color:#a7f3d0">KES ${sumPaid.toLocaleString()}</td>
          <td class="text-right" style="color:#fed7aa">KES ${sumArrears.toLocaleString()}</td>
          <td class="text-right" style="color:#bfdbfe">KES ${sumCurrent.toLocaleString()}</td>
          <td colspan="5" class="text-center">KCB STK Digital: KES ${sumKcb.toLocaleString()}</td>
        </tr>`,
    });
}

/**
 * Generates an Ultra-Premium Prepayments & Advance Rent (.xlsx) workbook with Organization Header.
 */
export async function exportPrepaymentsToExcel(
    rows: PrepaymentExportRow[],
    reportTitle = 'Prepayments & Advance Rent Audit Ledger',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = org.companyName;
    wb.created = new Date();

    const ws = wb.addWorksheet('Advance Prepayments', {
        pageSetup: {
            orientation: 'landscape',
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
            margins: { left: 0.35, right: 0.35, top: 0.55, bottom: 0.55, header: 0.25, footer: 0.25 },
        },
        views: [{ state: 'frozen', xSplit: 0, ySplit: 7 }],
    });

    const COLS: Array<{
        key: keyof PrepaymentExportRow;
        header: string;
        minWidth: number;
        headerArgb: string;
        type: 'center' | 'text' | 'currency';
    }> = [
        { key: 'no', header: '#', minWidth: 6, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'receiptCode', header: 'Receipt / Code', minWidth: 18, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'tenantName', header: 'Tenant Name', minWidth: 26, headerArgb: 'FF5B21B6', type: 'text' },
        { key: 'phone', header: 'Phone', minWidth: 15, headerArgb: 'FF5B21B6', type: 'center' },
        { key: 'locationName', header: 'Estate / Location', minWidth: 20, headerArgb: 'FF1D4ED8', type: 'text' },
        { key: 'unitName', header: 'Unit / Room', minWidth: 14, headerArgb: 'FF1D4ED8', type: 'center' },
        { key: 'monthlyRent', header: 'Base Rent', minWidth: 16, headerArgb: 'FF334155', type: 'currency' },
        { key: 'advancePaid', header: 'Advance Paid', minWidth: 18, headerArgb: 'FF047857', type: 'currency' },
        { key: 'advanceRemaining', header: 'Adv Remainder', minWidth: 17, headerArgb: 'FFB45309', type: 'currency' },
        { key: 'targetPeriod', header: 'Target Future Period', minWidth: 18, headerArgb: 'FF0F766E', type: 'center' },
        { key: 'status', header: 'Coverage Status', minWidth: 15, headerArgb: 'FF047857', type: 'center' },
        { key: 'currentDebt', header: 'Current Arrears', minWidth: 16, headerArgb: 'FF9F1239', type: 'currency' },
        { key: 'methodLabel', header: 'Method', minWidth: 15, headerArgb: 'FF0369A1', type: 'center' },
        { key: 'paymentDateLabel', header: 'Recorded Date', minWidth: 20, headerArgb: 'FF334155', type: 'center' },
        { key: 'typeLabel', header: 'Type', minWidth: 18, headerArgb: 'FF4C1D95', type: 'center' },
    ];

    const lastCol = colLetter(COLS.length);
    const computedWidths = COLS.map((c) => Math.max(c.minWidth, c.header.length + 4));

    ws.mergeCells(`A1:${lastCol}1`);
    ws.getRow(1).height = 50;
    const c1 = ws.getCell('A1');
    c1.value = org.companyName.toUpperCase();
    c1.font = { name: 'Calibri', size: 20, bold: true, color: { argb: 'FFFFFFFF' } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF071B45' } };
    c1.alignment = { horizontal: 'center', vertical: 'middle' };
    c1.border = medBorder('FF071B45');

    ws.mergeCells(`A2:${lastCol}2`);
    ws.getRow(2).height = 26;
    const c2 = ws.getCell('A2');
    c2.value = org.subline;
    c2.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFE0F2FE' } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    c2.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(`A3:${lastCol}3`);
    ws.getRow(3).height = 30;
    const c3 = ws.getCell('A3');
    c3.value = reportTitle.toUpperCase();
    c3.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
    c3.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A4:H4');
    ws.mergeCells(`I4:${lastCol}4`);
    ws.getRow(4).height = 24;
    const metaFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFEFF6FF' } };
    const metaFont = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
    const m1 = ws.getCell('A4');
    m1.value = `Generated: ${new Date().toLocaleString('en-KE', { dateStyle: 'full', timeStyle: 'short' })}`;
    m1.font = metaFont;
    m1.fill = metaFill;
    m1.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    m1.border = thinBorder('FFBFDBFE');

    const m2 = ws.getCell('I4');
    m2.value = `Prepared By: ${generatedBy}   |   Records in Scope: ${rows.length}`;
    m2.font = metaFont;
    m2.fill = metaFill;
    m2.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
    m2.border = thinBorder('FFBFDBFE');

    const sumAdv = rows.reduce((s, r) => s + r.advancePaid, 0);
    const sumRem = rows.reduce((s, r) => s + r.advanceRemaining, 0);
    const fullCount = rows.filter((r) => r.status === 'Paid').length;
    const creditSum = rows.filter((r) => r.status === 'Credit').reduce((s, r) => s + r.advancePaid, 0);

    ws.getRow(5).height = 30;
    [
        { range: 'A5:D5', label: `ENTRIES: ${rows.length} | TOTAL ADVANCE: KES ${sumAdv.toLocaleString()}`, bg: 'FFD1FAE5', fg: 'FF065F46', bd: 'FF6EE7B7' },
        { range: 'E5:H5', label: `FULL MONTHS COVERED: ${fullCount}`, bg: 'FFDBEAFE', fg: 'FF1E40AF', bd: 'FF93C5FD' },
        { range: 'I5:L5', label: `UNALLOCATED CREDITS: KES ${creditSum.toLocaleString()}`, bg: 'FFEDE9FE', fg: 'FF5B21B6', bd: 'FFC4B5FD' },
        { range: `M5:${lastCol}5`, label: `ADV REMAINDER: KES ${sumRem.toLocaleString()}`, bg: 'FFFFEDD5', fg: 'FF9A3412', bd: 'FFFDBA74' },
    ].forEach((b) => {
        ws.mergeCells(b.range);
        const cell = ws.getCell(b.range.split(':')[0]);
        cell.value = b.label;
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: b.fg } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: b.bg } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder(b.bd);
    });

    ws.getRow(6).height = 10;

    const headRow = ws.getRow(7);
    headRow.height = 34;
    COLS.forEach((col, i) => {
        const cell = headRow.getCell(i + 1);
        cell.value = col.header.toUpperCase();
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col.headerArgb } };
        cell.alignment = {
            horizontal: col.type === 'currency' ? 'right' : col.type === 'center' ? 'center' : 'left',
            vertical: 'middle',
            wrapText: true,
        };
        cell.border = medBorder('FF071B45');
    });

    rows.forEach((r, idx) => {
        const row = ws.getRow(8 + idx);
        row.height = 28;
        const baseBg = idx % 2 === 1 ? 'FFF8FAFF' : 'FFFFFFFF';

        COLS.forEach((col, cIdx) => {
            const cell = row.getCell(cIdx + 1);
            const val = r[col.key];
            cell.value = col.type === 'currency' ? Number(val || 0) : (val || '—');

            const strLen =
                col.type === 'currency'
                    ? `KES ${Number(val || 0).toLocaleString()}`.length
                    : String(cell.value).length;
            computedWidths[cIdx] = Math.max(computedWidths[cIdx], Math.min(44, strLen + 4));

            if (col.type === 'currency') {
                cell.numFmt = '"KES "#,##0';
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
            } else if (col.type === 'center') {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else {
                cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
            }

            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
            cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' }, bold: col.key === 'tenantName' };

            if (col.key === 'advancePaid') {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
                cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF047857' } };
            } else if (col.key === 'currentDebt') {
                const owe = Number(val) || 0;
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: owe > 0 ? 'FFFFF1F2' : 'FFECFDF5' } };
                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: owe > 0 ? 'FFBE123C' : 'FF047857' } };
            } else if (col.key === 'receiptCode') {
                cell.font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: 'FF334155' } };
            }

            cell.border = thinBorder('FFE2E8F0');
        });
    });

    const tIdx = 8 + rows.length;
    const tRow = ws.getRow(tIdx);
    tRow.height = 32;
    const totMap: Partial<Record<keyof PrepaymentExportRow, number | string>> = {
        tenantName: `GRAND TOTALS (${rows.length} PREPAYMENTS)`,
        advancePaid: sumAdv,
        advanceRemaining: sumRem,
    };

    COLS.forEach((col, cIdx) => {
        const cell = tRow.getCell(cIdx + 1);
        const val = totMap[col.key] ?? '';
        cell.value = val;
        if (col.type === 'currency' && typeof val === 'number') cell.numFmt = '"KES "#,##0';
        cell.alignment = {
            horizontal: col.type === 'currency' ? 'right' : col.key === 'tenantName' ? 'left' : 'center',
            vertical: 'middle',
            indent: col.key === 'tenantName' ? 1 : 0,
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
        cell.font = {
            name: 'Calibri',
            size: 10.5,
            bold: true,
            color: { argb: col.key === 'advancePaid' ? 'FFA7F3D0' : 'FFFFFFFF' },
        };
        cell.border = medBorder('FF071B45');
    });

    COLS.forEach((_, i) => {
        ws.getColumn(i + 1).width = computedWidths[i];
    });
    ws.autoFilter = {
        from: { row: 7, column: 1 },
        to: { row: 7 + Math.max(rows.length, 1), column: COLS.length },
    };
    await downloadWorkbook(wb, 'ARMS_Advance_Prepayments_Ledger');
}

/**
 * Opens an A4 Landscape print-ready Prepayments & Advance Rent PDF with Organization Header.
 */
export function exportPrepaymentsToPDF(
    rows: PrepaymentExportRow[],
    reportTitle = 'Prepayments & Advance Rent Audit Ledger',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const sumAdv = rows.reduce((s, r) => s + r.advancePaid, 0);
    const sumRem = rows.reduce((s, r) => s + r.advanceRemaining, 0);
    const fullCount = rows.filter((r) => r.status === 'Paid').length;
    const creditSum = rows.filter((r) => r.status === 'Credit').reduce((s, r) => s + r.advancePaid, 0);
    const uniqueTenants = new Set(rows.map((r) => `${r.tenantName}|${r.unitName}`)).size;

    renderPortfolioPdfWindow({
        org,
        reportTitle,
        generatedBy,
        recordCountLabel: `${rows.length} Prepayments`,
        kpis: [
            { label: 'Tenants Ahead', value: `${uniqueTenants} Tenants`, tone: 'blue' },
            { label: 'Total Advance Rent', value: `KES ${sumAdv.toLocaleString()}`, tone: 'emerald' },
            { label: 'Full Months Paid', value: `${fullCount} Covered`, tone: 'purple' },
            { label: 'Unallocated Credit', value: `KES ${creditSum.toLocaleString()}`, tone: 'amber' },
            { label: 'Advance Remainder', value: `KES ${sumRem.toLocaleString()}`, tone: 'rose' },
        ],
        bandHeaders: [
            { label: 'Receipt & Tenant Identity', colSpan: 3, cls: 'b-dark', align: 'left' },
            { label: 'Estate, Unit & Base Rent', colSpan: 3, cls: 'b-blue', align: 'center' },
            { label: 'Advance Coverage (KES)', colSpan: 4, cls: 'b-emerald', align: 'center' },
            { label: 'Arrears & Audit Channel', colSpan: 3, cls: 'b-rose', align: 'center' },
        ],
        colHeaders: [
            { label: '#', align: 'center' },
            { label: 'Receipt / Code', align: 'center' },
            { label: 'Tenant', align: 'left' },
            { label: 'Estate / Unit', align: 'left' },
            { label: 'Base Rent', align: 'right' },
            { label: 'Target Period', align: 'center' },
            { label: 'Advance Paid', align: 'right' },
            { label: 'Adv Rem.', align: 'right' },
            { label: 'Status', align: 'center' },
            { label: 'Type', align: 'center' },
            { label: 'Current Debt', align: 'right' },
            { label: 'Channel', align: 'center' },
            { label: 'Recorded Date', align: 'center' },
        ],
        bodyRowsHtml: rows
            .map(
                (r) => `<tr>
          <td class="text-center">${r.no}</td>
          <td class="text-center" style="font-family:monospace;font-weight:700">${escapeHtml(r.receiptCode)}</td>
          <td class="text-left" style="font-weight:800">${escapeHtml(r.tenantName)}<div style="font-size:8.5px;color:#64748b">${escapeHtml(r.phone || '—')}</div></td>
          <td class="text-left">${escapeHtml(r.locationName)} <span style="color:#4338ca;font-weight:700">(${escapeHtml(r.unitName)})</span></td>
          <td class="text-right">KES ${r.monthlyRent.toLocaleString()}</td>
          <td class="text-center" style="font-weight:700;color:#0f766e">${escapeHtml(r.targetPeriod)}</td>
          <td class="text-right" style="color:#047857;font-weight:900">KES ${r.advancePaid.toLocaleString()}</td>
          <td class="text-right" style="color:#b45309">${r.advanceRemaining > 0 ? `KES ${r.advanceRemaining.toLocaleString()}` : '—'}</td>
          <td class="text-center" style="font-weight:800">${escapeHtml(r.status)}</td>
          <td class="text-center" style="font-size:9px">${escapeHtml(r.typeLabel)}</td>
          <td class="text-right" style="color:${r.currentDebt > 0 ? '#be123c' : '#047857'};font-weight:800">${r.currentDebt > 0 ? `KES ${r.currentDebt.toLocaleString()}` : 'Clear'}</td>
          <td class="text-center" style="font-weight:700">${escapeHtml(r.methodLabel)}</td>
          <td class="text-center" style="font-size:9px">${escapeHtml(r.paymentDateLabel)}</td>
        </tr>`
            )
            .join(''),
        totalsRowHtml: `<tr>
          <td colspan="6" class="text-right">LEDGER TOTALS (${rows.length} PREPAYMENTS):</td>
          <td class="text-right" style="color:#a7f3d0">KES ${sumAdv.toLocaleString()}</td>
          <td class="text-right" style="color:#fed7aa">KES ${sumRem.toLocaleString()}</td>
          <td colspan="5" class="text-center">${fullCount} Full Covered · Credits: KES ${creditSum.toLocaleString()}</td>
        </tr>`,
    });
}

/**
 * Generates an Executive Late Rent Penalties & Arrears Exposure (.xlsx) workbook with Organization Header.
 */
export async function exportPenaltiesToExcel(
    rows: PenaltyExportRow[],
    reportTitle = 'Late Rent Penalties & Arrears Exposure Schedule',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = org.companyName;
    wb.created = new Date();

    const ws = wb.addWorksheet('Late Rent Penalties', {
        pageSetup: {
            orientation: 'landscape',
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
            margins: { left: 0.35, right: 0.35, top: 0.55, bottom: 0.55, header: 0.25, footer: 0.25 },
        },
        views: [{ state: 'frozen', xSplit: 0, ySplit: 7 }],
    });

    const COLS: Array<{
        key: keyof PenaltyExportRow;
        header: string;
        minWidth: number;
        headerArgb: string;
        type: 'center' | 'text' | 'currency' | 'number';
    }> = [
        { key: 'no', header: '#', minWidth: 6, headerArgb: 'FF0F172A', type: 'center' },
        { key: 'tenantName', header: 'Tenant Name', minWidth: 26, headerArgb: 'FF4C1D95', type: 'text' },
        { key: 'phone', header: 'Phone', minWidth: 15, headerArgb: 'FF4C1D95', type: 'center' },
        { key: 'unitName', header: 'Unit / Room', minWidth: 13, headerArgb: 'FF1D4ED8', type: 'center' },
        { key: 'locationName', header: 'Estate / Location', minWidth: 20, headerArgb: 'FF1D4ED8', type: 'text' },
        { key: 'monthlyRent', header: 'Base Rent', minWidth: 15, headerArgb: 'FF047857', type: 'currency' },
        { key: 'rentBalance', header: 'Unpaid Rent', minWidth: 16, headerArgb: 'FF0369A1', type: 'currency' },
        { key: 'penaltyDays', header: 'Late Days', minWidth: 11, headerArgb: 'FFC2410C', type: 'number' },
        { key: 'penaltyRate', header: 'Policy Rate', minWidth: 12, headerArgb: 'FF334155', type: 'center' },
        { key: 'totalPenalty', header: 'Penalty Fee', minWidth: 16, headerArgb: 'FF9F1239', type: 'currency' },
        { key: 'totalDue', header: 'Rent + Penalty', minWidth: 18, headerArgb: 'FF059669', type: 'currency' },
        { key: 'overallArrears', header: 'Total Debt', minWidth: 17, headerArgb: 'FFB45309', type: 'currency' },
        { key: 'status', header: 'Penalty Status', minWidth: 20, headerArgb: 'FF5B21B6', type: 'center' },
    ];

    const lastCol = colLetter(COLS.length);
    const computedWidths = COLS.map((c) => Math.max(c.minWidth, c.header.length + 4));

    ws.mergeCells(`A1:${lastCol}1`);
    ws.getRow(1).height = 50;
    const c1 = ws.getCell('A1');
    c1.value = org.companyName.toUpperCase();
    c1.font = { name: 'Calibri', size: 20, bold: true, color: { argb: 'FFFFFFFF' } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF071B45' } };
    c1.alignment = { horizontal: 'center', vertical: 'middle' };
    c1.border = medBorder('FF071B45');

    ws.mergeCells(`A2:${lastCol}2`);
    ws.getRow(2).height = 26;
    const c2 = ws.getCell('A2');
    c2.value = org.subline;
    c2.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFE0F2FE' } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    c2.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(`A3:${lastCol}3`);
    ws.getRow(3).height = 30;
    const c3 = ws.getCell('A3');
    c3.value = reportTitle.toUpperCase();
    c3.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBE123C' } };
    c3.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A4:G4');
    ws.mergeCells(`H4:${lastCol}4`);
    ws.getRow(4).height = 24;
    const metaFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFEFF6FF' } };
    const metaFont = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
    const m1 = ws.getCell('A4');
    m1.value = `Generated: ${new Date().toLocaleString('en-KE', { dateStyle: 'full', timeStyle: 'short' })}`;
    m1.font = metaFont;
    m1.fill = metaFill;
    m1.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    m1.border = thinBorder('FFBFDBFE');

    const m2 = ws.getCell('H4');
    m2.value = `Prepared By: ${generatedBy}   |   Records in Scope: ${rows.length}`;
    m2.font = metaFont;
    m2.fill = metaFill;
    m2.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
    m2.border = thinBorder('FFBFDBFE');

    const sumPenalty = rows.reduce((s, r) => s + r.totalPenalty, 0);
    const sumRent = rows.reduce((s, r) => s + r.rentBalance, 0);
    const sumDue = rows.reduce((s, r) => s + r.totalDue, 0);
    const sumOverall = rows.reduce((s, r) => s + r.overallArrears, 0);

    ws.getRow(5).height = 30;
    [
        { range: 'A5:D5', label: `TENANTS: ${rows.length} | UNPAID RENT: KES ${sumRent.toLocaleString()}`, bg: 'FFDBEAFE', fg: 'FF1E40AF', bd: 'FF93C5FD' },
        { range: 'E5:G5', label: `TOTAL PENALTIES (10%): KES ${sumPenalty.toLocaleString()}`, bg: 'FFFFE4E6', fg: 'FF9F1239', bd: 'FFFDA4AF' },
        { range: 'H5:J5', label: `RENT + PENALTY: KES ${sumDue.toLocaleString()}`, bg: 'FFD1FAE5', fg: 'FF065F46', bd: 'FF6EE7B7' },
        { range: `K5:${lastCol}5`, label: `ALL-TIME DEBT: KES ${sumOverall.toLocaleString()}`, bg: 'FFEDE9FE', fg: 'FF5B21B6', bd: 'FFC4B5FD' },
    ].forEach((b) => {
        ws.mergeCells(b.range);
        const cell = ws.getCell(b.range.split(':')[0]);
        cell.value = b.label;
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: b.fg } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: b.bg } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder(b.bd);
    });

    ws.getRow(6).height = 10;

    const headRow = ws.getRow(7);
    headRow.height = 34;
    COLS.forEach((col, i) => {
        const cell = headRow.getCell(i + 1);
        cell.value = col.header.toUpperCase();
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col.headerArgb } };
        cell.alignment = {
            horizontal: col.type === 'currency' || col.type === 'number' ? 'right' : col.type === 'center' ? 'center' : 'left',
            vertical: 'middle',
            wrapText: true,
        };
        cell.border = medBorder('FF071B45');
    });

    rows.forEach((r, idx) => {
        const row = ws.getRow(8 + idx);
        row.height = 26;
        const baseBg = idx % 2 === 1 ? 'FFF8FAFF' : 'FFFFFFFF';

        COLS.forEach((col, cIdx) => {
            const cell = row.getCell(cIdx + 1);
            const val = r[col.key];
            cell.value = col.type === 'currency' || col.type === 'number' ? Number(val || 0) : (val || '—');

            const strLen =
                col.type === 'currency'
                    ? `KES ${Number(val || 0).toLocaleString()}`.length
                    : String(cell.value).length;
            computedWidths[cIdx] = Math.max(computedWidths[cIdx], Math.min(40, strLen + 4));

            if (col.type === 'currency') {
                cell.numFmt = '"KES "#,##0';
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
            } else if (col.type === 'number') {
                cell.numFmt = '#,##0';
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
            } else if (col.type === 'center') {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else {
                cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
            }

            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
            cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' }, bold: col.key === 'tenantName' };

            if (col.key === 'totalPenalty' && Number(val) > 0) {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF1F2' } };
                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFBE123C' } };
            } else if (col.key === 'totalDue') {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF047857' } };
            }

            cell.border = thinBorder('FFE2E8F0');
        });
    });

    const tIdx = 8 + rows.length;
    const tRow = ws.getRow(tIdx);
    tRow.height = 30;
    const totMap: Partial<Record<keyof PenaltyExportRow, number | string>> = {
        tenantName: `GRAND TOTALS (${rows.length} TENANTS)`,
        monthlyRent: rows.reduce((s, r) => s + r.monthlyRent, 0),
        rentBalance: sumRent,
        totalPenalty: sumPenalty,
        totalDue: sumDue,
        overallArrears: sumOverall,
    };

    COLS.forEach((col, cIdx) => {
        const cell = tRow.getCell(cIdx + 1);
        const val = totMap[col.key] ?? '';
        cell.value = val;
        if (col.type === 'currency' && typeof val === 'number') cell.numFmt = '"KES "#,##0';
        cell.alignment = {
            horizontal: col.type === 'currency' ? 'right' : col.key === 'tenantName' ? 'left' : 'center',
            vertical: 'middle',
            indent: col.key === 'tenantName' ? 1 : 0,
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
        cell.font = {
            name: 'Calibri',
            size: 10.5,
            bold: true,
            color: { argb: col.key === 'totalPenalty' ? 'FFFCA5A5' : 'FFFFFFFF' },
        };
        cell.border = medBorder('FF071B45');
    });

    COLS.forEach((_, i) => {
        ws.getColumn(i + 1).width = computedWidths[i];
    });
    ws.autoFilter = {
        from: { row: 7, column: 1 },
        to: { row: 7 + Math.max(rows.length, 1), column: COLS.length },
    };
    await downloadWorkbook(wb, 'ARMS_Late_Penalties_Ledger');
}

/**
 * Opens an A4 Landscape print-ready Late Penalties Schedule PDF with Organization Header.
 */
export function exportPenaltiesToPDF(
    rows: PenaltyExportRow[],
    reportTitle = 'Late Rent Penalties & Arrears Exposure Schedule',
    generatedBy = 'ARMS Admin',
    orgProfile?: OrgProfileMeta
) {
    const org = resolveOrg(orgProfile);
    const sumPenalty = rows.reduce((s, r) => s + r.totalPenalty, 0);
    const sumRent = rows.reduce((s, r) => s + r.rentBalance, 0);
    const sumDue = rows.reduce((s, r) => s + r.totalDue, 0);
    const sumOverall = rows.reduce((s, r) => s + r.overallArrears, 0);
    const penalizedCount = rows.filter((r) => r.totalPenalty > 0).length;

    renderPortfolioPdfWindow({
        org,
        reportTitle,
        generatedBy,
        recordCountLabel: `${rows.length} Tenants`,
        kpis: [
            { label: 'Penalized Accounts', value: `${penalizedCount} / ${rows.length}`, tone: 'rose' },
            { label: 'Unpaid Month Rent', value: `KES ${sumRent.toLocaleString()}`, tone: 'blue' },
            { label: '10% Penalties Due', value: `KES ${sumPenalty.toLocaleString()}`, tone: 'amber' },
            { label: 'Rent + Penalty', value: `KES ${sumDue.toLocaleString()}`, tone: 'emerald' },
            { label: 'Total All-Time Debt', value: `KES ${sumOverall.toLocaleString()}`, tone: 'purple' },
        ],
        bandHeaders: [
            { label: 'Tenant & Unit Identity', colSpan: 4, cls: 'b-dark', align: 'left' },
            { label: 'Monthly Rent & Overdue', colSpan: 4, cls: 'b-blue', align: 'center' },
            { label: 'Penalties, Total Due & Status', colSpan: 4, cls: 'b-rose', align: 'center' },
        ],
        colHeaders: [
            { label: '#', align: 'center' },
            { label: 'Tenant', align: 'left' },
            { label: 'Estate / Unit', align: 'left' },
            { label: 'Base Rent', align: 'right' },
            { label: 'Unpaid Rent', align: 'right' },
            { label: 'Late Days', align: 'center' },
            { label: 'Rate', align: 'center' },
            { label: 'Total Penalty', align: 'right' },
            { label: 'Rent + Penalty', align: 'right' },
            { label: 'Total Debt', align: 'right' },
            { label: 'Policy Status', align: 'center' },
            { label: 'Phone', align: 'center' },
        ],
        bodyRowsHtml: rows
            .map(
                (r) => `<tr>
          <td class="text-center">${r.no}</td>
          <td class="text-left" style="font-weight:800">${escapeHtml(r.tenantName)}</td>
          <td class="text-left">${escapeHtml(r.locationName)} <span style="color:#4338ca;font-weight:700">(${escapeHtml(r.unitName)})</span></td>
          <td class="text-right">KES ${r.monthlyRent.toLocaleString()}</td>
          <td class="text-right" style="color:#1d4ed8;font-weight:700">KES ${r.rentBalance.toLocaleString()}</td>
          <td class="text-center">${r.penaltyDays > 0 ? `${r.penaltyDays}d` : '—'}</td>
          <td class="text-center">${escapeHtml(r.penaltyRate || '10%')}</td>
          <td class="text-right" style="color:${r.totalPenalty > 0 ? '#be123c' : '#64748b'};font-weight:900">${r.totalPenalty > 0 ? `+KES ${r.totalPenalty.toLocaleString()}` : 'KES 0'}</td>
          <td class="text-right" style="color:#047857;font-weight:800">KES ${r.totalDue.toLocaleString()}</td>
          <td class="text-right" style="color:#b45309;font-weight:800">KES ${r.overallArrears.toLocaleString()}</td>
          <td class="text-center" style="font-size:9px;font-weight:700">${escapeHtml(r.status)}</td>
          <td class="text-center" style="font-family:monospace;font-size:9px">${escapeHtml(r.phone || '—')}</td>
        </tr>`
            )
            .join(''),
        totalsRowHtml: `<tr>
          <td colspan="4" class="text-right">LEDGER TOTALS (${rows.length} TENANTS):</td>
          <td class="text-right" style="color:#bfdbfe">KES ${sumRent.toLocaleString()}</td>
          <td colspan="2" class="text-center">${penalizedCount} Penalized</td>
          <td class="text-right" style="color:#fecdd3">+KES ${sumPenalty.toLocaleString()}</td>
          <td class="text-right" style="color:#a7f3d0">KES ${sumDue.toLocaleString()}</td>
          <td class="text-right" style="color:#fde68a">KES ${sumOverall.toLocaleString()}</td>
          <td colspan="2" />
        </tr>`,
    });
}
