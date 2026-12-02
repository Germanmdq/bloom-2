import { IconCash, IconCreditCard, IconDeviceMobile, IconReceipt } from "@tabler/icons-react";

export function getPaymentIcon(method: string) {
    switch (method) {
        case 'CASH': return <IconCash size={16} className="text-green-600" />;
        case 'CARD': return <IconCreditCard size={16} className="text-blue-600" />;
        case 'MERCADO_PAGO': return <IconDeviceMobile size={16} className="text-sky-500" />;
        default: return <IconReceipt size={16} className="text-gray-400" />;
    }
}

export function getPaymentLabel(method: string): string {
    switch (method) {
        case 'CASH': return 'Efectivo';
        case 'CARD': return 'Tarjeta';
        case 'MERCADO_PAGO': return 'Mercado Pago';
        case 'CUENTA_CORRIENTE': return 'Cuenta corriente';
        case 'BANK_TRANSFER':
        case 'TRANSFER': return 'Transferencia';
        case 'SANTANDER_RIO': return 'Santander';
        case 'GETNET': return 'Getnet';
        case 'PENDING': return 'Efectivo o tarjeta';
        default: return method || 'Sin definir';
    }
}
