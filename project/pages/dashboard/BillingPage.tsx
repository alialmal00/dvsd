import React, { useEffect, useMemo, useRef, useState } from 'react';
import api from '../../services/api';
import { FiDownload, FiCalendar, FiTrash2, FiRefreshCw, FiCreditCard, FiCheckCircle, FiXCircle, FiClock, FiFileText, FiPrinter, FiEye, FiX } from 'react-icons/fi';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

interface Payment {
  id: number | string;
  invoice_number?: string;
  plan_name: string;
  duration: string;
  amount: number;
  original_amount?: number;
  status: 'pending' | 'success' | 'failed' | string;
  created_at: string;
  paid_at: string | null;
  description: string;
  gateway_track_id?: string;
  ref_id?: string;
}

const formatPrice = (price: number) => new Intl.NumberFormat('fa-IR').format(price || 0);
const durationText = (duration: string) => duration === '1m' ? '۱ ماهه' : duration === '3m' ? '۳ ماهه' : duration === '9m' ? '۹ ماهه' : duration;
const statusInfo = (status: string) => {
  if (status === 'success') return { text: 'موفق', icon: <FiCheckCircle />, cls: 'success' };
  if (status === 'pending') return { text: 'در انتظار پرداخت', icon: <FiClock />, cls: 'pending' };
  return { text: 'ناموفق', icon: <FiXCircle />, cls: 'failed' };
};

const BillingPage: React.FC = () => {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<Payment | null>(null);
  const invoiceRef = useRef<HTMLDivElement>(null);

  useEffect(() => { loadData(); }, []);

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3500);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const response = await api.get('/subscription/billing');
      if (response.data.success) setPayments(response.data.data.payments || []);
    } catch (error: any) {
      showMessage('error', error.response?.data?.message || 'خطا در دریافت صورتحساب‌ها');
    } finally {
      setLoading(false);
    }
  };

  const stats = useMemo(() => {
    const successful = payments.filter(p => p.status === 'success');
    const pending = payments.filter(p => p.status === 'pending');
    return {
      totalPaid: successful.reduce((s, p) => s + Number(p.amount || 0), 0),
      successCount: successful.length,
      pendingCount: pending.length,
      totalCount: payments.length,
      lastPayment: successful[0]?.paid_at || successful[0]?.created_at || null
    };
  }, [payments]);

  const deleteInvoice = async (payment: Payment) => {
    if (!confirm('این صورتحساب از لیست شما حذف شود؟')) return;
    try {
      // در production برای جلوگیری از خطای 404/405 روی متد DELETE، حذف صورتحساب از مسیر POST انجام می‌شود.
      const res = await api.post(`/subscription/billing/${payment.id}/delete`);
      if (res.data.success) {
        setPayments(prev => prev.filter(p => String(p.id) !== String(payment.id)));
        showMessage('success', 'صورتحساب حذف شد');
      }
    } catch (error: any) {
      showMessage('error', error.response?.data?.message || 'خطا در حذف صورتحساب');
    }
  };

  const downloadInvoicePdf = async (payment: Payment) => {
    setSelectedInvoice(payment);
    setTimeout(async () => {
      if (!invoiceRef.current) return;
      try {
        const canvas = await html2canvas(invoiceRef.current, { scale: 2, backgroundColor: '#ffffff', logging: false });
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const imgWidth = pageWidth - 20;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        let heightLeft = imgHeight;
        let position = 10;
        pdf.addImage(imgData, 'PNG', 10, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
        while (heightLeft > 0) {
          position = heightLeft - imgHeight + 10;
          pdf.addPage();
          pdf.addImage(imgData, 'PNG', 10, position, imgWidth, imgHeight);
          heightLeft -= pageHeight;
        }
        pdf.save(`invoice-${payment.invoice_number || payment.id}.pdf`);
      } catch (_) {
        showMessage('error', 'خطا در ساخت PDF');
      }
    }, 100);
  };

  const printInvoice = (payment: Payment) => {
    setSelectedInvoice(payment);
    setTimeout(() => window.print(), 100);
  };

  if (loading) {
    return <div className="billing-loading"><div className="billing-spinner" /><p>در حال بارگذاری صورتحساب‌ها...</p><style>{styles}</style></div>;
  }

  return (
    <div className="billing-pro" dir="rtl">
      {message && <div className={`billing-toast ${message.type}`}>{message.type === 'success' ? <FiCheckCircle /> : <FiXCircle />} {message.text}</div>}

      <section className="billing-head">
        <div className="billing-head-main">
          <div className="billing-head-icon"><FiCreditCard /></div>
          <div>
            <h1>صورتحساب‌ها</h1>
            <p>تاریخچه پرداخت‌ها و دانلود فاکتور</p>
          </div>
        </div>
        <button type="button" className="billing-refresh" onClick={loadData}><FiRefreshCw /> بروزرسانی</button>
      </section>

      <section className="billing-stats">
        {[
          { icon: <FiCreditCard />, label: 'مجموع پرداخت موفق', value: `${formatPrice(stats.totalPaid)} تومان`, color: '#10b981' },
          { icon: <FiFileText />, label: 'تعداد فاکتورها', value: stats.totalCount, color: '#1e40af' },
          { icon: <FiClock />, label: 'در انتظار پرداخت', value: stats.pendingCount, color: '#f59e0b' },
          { icon: <FiCalendar />, label: 'آخرین پرداخت', value: stats.lastPayment ? new Date(stats.lastPayment).toLocaleDateString('fa-IR') : '—', color: '#3b82f6' }
        ].map((s, i) => <div className="billing-stat" key={i} style={{ '--c': s.color } as React.CSSProperties}><div>{s.icon}</div><strong>{s.value}</strong><span>{s.label}</span></div>)}
      </section>

      <section className="billing-list-card">
        <div className="billing-list-head"><h2>تاریخچه صورتحساب‌ها</h2><span>{payments.length.toLocaleString('fa-IR')} مورد</span></div>
        {payments.length === 0 ? (
          <div className="billing-empty"><FiFileText /><h3>هنوز صورتحسابی ثبت نشده است</h3><p>پس از خرید اشتراک، فاکتورهای شما در این بخش نمایش داده می‌شود.</p></div>
        ) : (
          <div className="invoice-grid">
            {payments.map(payment => {
              const st = statusInfo(payment.status);
              return (
                <article className="invoice-card" key={payment.id}>
                  <div className="invoice-top"><span className={`invoice-status ${st.cls}`}>{st.icon}{st.text}</span><span className="invoice-no">{payment.invoice_number || `AZ-${payment.id}`}</span></div>
                  <h3>{payment.plan_name || payment.description || 'اشتراک آزمونیک'}</h3>
                  <div className="invoice-meta"><span><FiCalendar /> {new Date(payment.created_at).toLocaleDateString('fa-IR')}</span><span>{durationText(payment.duration)}</span></div>
                  <div className="invoice-amount"><strong>{formatPrice(payment.amount)}</strong><span>تومان</span></div>
                  <div className="invoice-ref"><span>کد پیگیری:</span><b>{payment.gateway_track_id || payment.ref_id || '—'}</b></div>
                  <div className="invoice-actions">
                    <button onClick={() => setSelectedInvoice(payment)}><FiEye /> مشاهده</button>
                    <button onClick={() => downloadInvoicePdf(payment)} disabled={payment.status !== 'success'}><FiDownload /> PDF</button>
                    <button onClick={() => printInvoice(payment)} disabled={payment.status !== 'success'}><FiPrinter /> چاپ</button>
                    <button className="danger" onClick={() => deleteInvoice(payment)}><FiTrash2 /> حذف</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {selectedInvoice && <InvoicePreview refEl={invoiceRef} payment={selectedInvoice} onClose={() => setSelectedInvoice(null)} />}
      <style>{styles}</style>
    </div>
  );
};

const InvoicePreview = ({ payment, onClose, refEl }: { payment: Payment; onClose: () => void; refEl: React.RefObject<HTMLDivElement> }) => {
  const st = statusInfo(payment.status);
  return (
    <div className="invoice-modal" onClick={onClose}>
      <div className="invoice-paper-wrap" onClick={e => e.stopPropagation()}>
        <button className="invoice-close" onClick={onClose}><FiX /></button>
        <div className="invoice-paper" ref={refEl}>
          <div className="paper-head"><div><h2>فاکتور آزمونیک</h2><p>شماره: {payment.invoice_number || `AZ-${payment.id}`}</p></div><span className={`invoice-status ${st.cls}`}>{st.text}</span></div>
          <div className="paper-grid"><div><span>پلن</span><b>{payment.plan_name}</b></div><div><span>مدت</span><b>{durationText(payment.duration)}</b></div><div><span>تاریخ صدور</span><b>{new Date(payment.created_at).toLocaleDateString('fa-IR')}</b></div><div><span>تاریخ پرداخت</span><b>{payment.paid_at ? new Date(payment.paid_at).toLocaleDateString('fa-IR') : '—'}</b></div></div>
          <div className="paper-amount"><span>مبلغ نهایی</span><strong>{formatPrice(payment.amount)} تومان</strong></div>
          <div className="paper-ref"><span>کد پیگیری / مرجع</span><b>{payment.gateway_track_id || payment.ref_id || '—'}</b></div>
          <p className="paper-footer">این فاکتور به صورت الکترونیکی صادر شده و برای پیگیری پرداخت قابل استفاده است.</p>
        </div>
      </div>
    </div>
  );
};

const styles = `
.billing-pro{max-width:1080px;margin:0 auto;padding:0 0 8px;direction:rtl;color:#0f172a;min-width:0}
.billing-head{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px 16px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.billing-head-main{display:flex;align-items:center;gap:12px;min-width:0}
.billing-head-icon{width:40px;height:40px;border-radius:12px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;font-size:1.15rem;flex-shrink:0}
.billing-head h1{margin:0;font-size:1.1rem}
.billing-head p{margin:2px 0 0;font-size:.8rem;color:#64748b}
.billing-refresh{border:1px solid #e2e8f0;background:#fff;color:#1e293b;border-radius:10px;padding:8px 12px;display:flex;align-items:center;gap:6px;font-family:inherit;font-weight:700;cursor:pointer}
.billing-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px}
.billing-stat{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px;min-width:0}
.billing-stat div{width:36px;height:36px;border-radius:10px;background:#eff6ff;color:var(--c,#1e40af);display:flex;align-items:center;justify-content:center}
.billing-stat strong{display:block;margin-top:8px;font-size:.95rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.billing-stat span{color:#64748b;font-size:.72rem}
.billing-list-card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px}
.billing-list-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px}
.billing-list-head h2{margin:0;font-size:1rem}
.billing-list-head span{background:#f1f5f9;border-radius:999px;padding:3px 10px;color:#64748b;font-size:.72rem}
.invoice-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:10px}
.invoice-card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px;min-width:0}
.invoice-top{display:flex;justify-content:space-between;align-items:center;gap:8px}
.invoice-status{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:4px 8px;font-size:.7rem;font-weight:700}
.invoice-status.success{background:#dcfce7;color:#166534}
.invoice-status.pending{background:#fffbeb;color:#92400e}
.invoice-status.failed{background:#fee2e2;color:#991b1b}
.invoice-no{font-size:.7rem;color:#94a3b8}
.invoice-card h3{margin:10px 0 8px;font-size:.95rem}
.invoice-meta{display:flex;justify-content:space-between;gap:8px;color:#64748b;font-size:.74rem;flex-wrap:wrap}
.invoice-meta span{display:flex;align-items:center;gap:5px}
.invoice-amount{margin:12px 0;background:#f8fafc;border-radius:12px;padding:12px;text-align:center}
.invoice-amount strong{font-size:1.2rem;color:#1e3a8a}
.invoice-amount span{margin-right:5px;color:#64748b}
.invoice-ref{display:flex;justify-content:space-between;gap:8px;font-size:.74rem;color:#64748b;margin-bottom:12px;flex-wrap:wrap}
.invoice-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.invoice-actions button{border:0;border-radius:10px;padding:8px 4px;font-family:inherit;font-size:.7rem;font-weight:700;cursor:pointer;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;gap:4px}
.invoice-actions button:disabled{opacity:.35;cursor:not-allowed}
.invoice-actions .danger{background:#fef2f2;color:#b91c1c}
.billing-empty,.billing-loading{text-align:center;padding:40px 16px;color:#94a3b8}
.billing-empty svg{font-size:2.4rem;margin-bottom:10px}
.billing-empty h3{color:#334155}
.billing-spinner{width:36px;height:36px;border:3px solid #e2e8f0;border-top-color:#1e40af;border-radius:50%;animation:spin .8s linear infinite;margin:0 auto 12px}
.billing-toast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:1100;background:#fff;border-radius:12px;padding:10px 14px;box-shadow:0 8px 24px rgba(15,23,42,.12);display:flex;gap:8px;align-items:center;border:1px solid #e2e8f0;font-weight:700;max-width:calc(100% - 24px)}
.billing-toast.success{border-color:#a7f3d0;color:#166534}
.billing-toast.error{border-color:#fecaca;color:#991b1b}
.invoice-modal{position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:1200;display:flex;align-items:center;justify-content:center;padding:16px}
.invoice-paper-wrap{position:relative;width:min(720px,100%);max-height:90dvh;overflow:auto}
.invoice-close{position:absolute;top:8px;left:8px;width:36px;height:36px;border:0;border-radius:10px;background:#fff;border:1px solid #e2e8f0;z-index:2;cursor:pointer}
.invoice-paper{background:#fff;border-radius:14px;padding:22px;color:#0f172a}
.paper-head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #e2e8f0;padding-bottom:12px;margin-bottom:12px;gap:8px}
.paper-head h2{margin:0;color:#1e3a8a;font-size:1.1rem}
.paper-head p{margin:4px 0 0;color:#64748b}
.paper-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.paper-grid div,.paper-ref{background:#f8fafc;border-radius:12px;padding:12px}
.paper-grid span,.paper-ref span{display:block;color:#64748b;font-size:.72rem;margin-bottom:4px}
.paper-amount{margin:12px 0;background:#eff6ff;border-radius:12px;padding:14px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.paper-amount strong{font-size:1.2rem;color:#1e3a8a}
.paper-footer{text-align:center;color:#64748b;font-size:.78rem;margin-top:16px}
@keyframes spin{to{transform:rotate(360deg)}}
@media print{body *{visibility:hidden}.invoice-paper,.invoice-paper *{visibility:visible}.invoice-paper{position:fixed;inset:0;border-radius:0;box-shadow:none}.invoice-close{display:none}}
@media(max-width:900px){.billing-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){
  .billing-refresh{width:100%;justify-content:center}
  .invoice-grid{grid-template-columns:1fr}
  .invoice-actions{grid-template-columns:1fr 1fr}
  .paper-grid{grid-template-columns:1fr}
  .invoice-modal{padding:0;align-items:stretch}
  .invoice-paper-wrap{width:100%;max-height:100dvh;height:100%}
  .invoice-paper{border-radius:0;min-height:100%}
}
`;

export default BillingPage;
