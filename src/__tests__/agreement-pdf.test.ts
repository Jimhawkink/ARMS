import { describe, it, expect } from 'vitest';
import { buildAgreementPrintHtml } from '../lib/exportAgreementPDF';

describe('A4 Signable Tenancy Agreement PDF Builder', () => {
    const template = {
        title: 'Alpha Tenancy Agreement',
        content:
            'RESIDENTIAL TENANCY AGREEMENT\n\n' +
            'LANDLORD: {{admin_name}}\n' +
            'TENANT: {{tenant_name}}\n' +
            'PREMISES: Unit {{unit_name}}, {{location_name}}\n\n' +
            '1. RENT\n' +
            'Monthly rent is {{monthly_rent}} and deposit is {{deposit_amount}} starting {{lease_start_date}} ending {{lease_end_date}}.\n\n' +
            'NOTE: 10% FLAT RATE WILL BE SUBJECTED ON RENT DUE AFTER 5TH OF EVERY MONTH\n\n' +
            'By digitally signing this agreement on the mobile application, the Tenant confirms acceptance.',
        admin_name: 'Jimhawkins Korir',
        admin_title: 'Super Admin',
        admin_signature_url: 'https://example.com/sig.png',
        version: 'v1.0',
    };

    it('generates a clean A4 hardcopy blank signable form with fillable ink lines', () => {
        const html = buildAgreementPrintHtml({
            mode: 'blank',
            template,
            orgProfile: { companyName: 'ALPHA SOLUTIONS', phone: '0700000000' },
        });

        expect(html).toContain('@page');
        expect(html).toContain('size: A4 portrait');
        expect(html).toContain('ALPHA SOLUTIONS');
        expect(html).toContain('Jimhawkins Korir');
        expect(html).toContain('class="fill-blank"');
        expect(html).toContain('National ID / PP:');
        expect(html).toContain('Landlord Witness');
        expect(html).not.toContain('{{tenant_name}}');
        expect(html).not.toContain('John Mwangi');
        expect(html).toContain('By signing below (or digitally via the ARMS mobile portal)');
    });

    it('generates a tenant-prefilled A4 agreement with escaped details and signature boxes', () => {
        const html = buildAgreementPrintHtml({
            mode: 'prefilled',
            template,
            tenantData: {
                agreementId: 42,
                tenantName: 'Abigael <Test> Chamndany',
                idNumber: '31234567',
                phone: '0743492892',
                unitName: 'ROOM 5',
                locationName: 'HIGHRISE',
                monthlyRent: 4500,
                depositAmount: 4500,
                leaseStartDate: '2026-04-01',
                accepted: false,
            },
        });

        expect(html).toContain('AGR-0042');
        expect(html).toContain('Abigael &lt;Test&gt; Chamndany');
        expect(html).toContain('31234567');
        expect(html).toContain('ROOM 5');
        expect(html).toContain('KES 4,500');
        expect(html).toContain('https://example.com/sig.png');
        expect(html).not.toContain('Digitally Verified on Mobile App');
    });

    it('includes digital verification badge when prefilled agreement was signed on mobile', () => {
        const html = buildAgreementPrintHtml({
            mode: 'prefilled',
            template,
            tenantData: {
                agreementId: 7,
                tenantName: 'Granton Mutai',
                unitName: 'Room 34',
                locationName: 'HIGHRISE',
                monthlyRent: 4500,
                depositAmount: 4500,
                accepted: true,
                signedAt: '2026-12-01T10:00:00Z',
                signatureText: 'Granton K Mutai',
            },
        });

        expect(html).toContain('Digitally Verified on Mobile App');
        expect(html).toContain('Granton K Mutai');
    });
});
