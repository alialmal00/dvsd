// src/pages/AdvisorPage.tsx
import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { sendMessageToAdvisor } from '../services/advisorService';
import { useEntitlements } from '../context/EntitlementsContext';
import {
  FiSend, FiAlertCircle,
  FiMessageSquare, FiClock, FiZap, FiCopy, FiCheck
} from 'react-icons/fi';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

interface AdvisorPageProps {
  userRole: string;
  userName?: string;
  onClose?: () => void;
  limits?: {
    maxAdvisorMessages: number;
    maxAdvisorChars: number;
    advisorUsed: number;
  };
}

const AdvisorPage: React.FC<AdvisorPageProps> = ({
  userRole,
  userName,
  limits
}) => {
  const navigate = useNavigate();
  const { entitlements, limit: entLimit } = useEntitlements();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const noPlan = Boolean(entitlements?.requires_subscription) || !entitlements?.plan;
  const maxMessages = noPlan ? 0 : Number(limits?.maxAdvisorMessages ?? entLimit('advisor_chat') ?? 0) || 0;
  const maxChars = noPlan ? 0 : Number(limits?.maxAdvisorChars ?? entLimit('advisor_message_chars') ?? 0) || 0;
  const usedMessages = Number(limits?.advisorUsed ?? entitlements?.usage?.advisor_used ?? 0) || 0;
  const remainingMessages = Math.max(0, maxMessages - usedMessages);
  const isLimitReached = remainingMessages <= 0;

  const roleConfig: Record<string, {
    title: string;
    subtitle: string;
    placeholder: string;
    welcomeMessage: string;
  }> = {
    student: {
      title: 'مشاور درسی',
      subtitle: 'پاسخگویی سوالات درسی و روش مطالعه',
      placeholder: 'سوال درسی خود را بنویسید...',
      welcomeMessage: `سلام ${userName || 'دانش‌آموز'} عزیز.\n\nهر سؤال درسی، روش مطالعه یا مشکل یادگیری را بپرسید.`
    },
    teacher: {
      title: 'مشاور معلمان',
      subtitle: 'پاسخگویی سوالات تدریس و طراحی آزمون',
      placeholder: 'سوال خود درباره تدریس یا آزمون را بنویسید...',
      welcomeMessage: `سلام ${userName || 'استاد'} گرامی.\n\nدر روش تدریس، طراحی آزمون و مسائل درسی می‌توانم کمک کنم.`
    },
    university: {
      title: 'مشاور دانشگاهی',
      subtitle: 'پاسخگویی سوالات تخصصی و پژوهشی',
      placeholder: 'سوال تخصصی یا پژوهشی خود را بنویسید...',
      welcomeMessage: `سلام ${userName || 'دانشجو'} گرامی.\n\nدر مباحث تخصصی، تحقیق و نگارش می‌توانم کمک کنم.`
    }
  };

  const config = roleConfig[userRole] || roleConfig.student;

  useEffect(() => {
    if (messages.length === 0) {
      setMessages([{
        role: 'assistant',
        content: config.welcomeMessage,
        timestamp: new Date()
      }]);
    }
  }, [userRole, userName]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages]);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
      inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 140)}px`;
    }
  }, [input]);

  const handleSend = async () => {
    if (isLimitReached) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: noPlan
          ? 'برای استفاده از مشاور آموزشی باید اشتراک فعال داشته باشید.'
          : `سقف ${maxMessages} پیام مشاور ماهانه شما کامل شده است.`,
        timestamp: new Date(),
      }]);
      return;
    }

    if (input.length > maxChars) {
      setMessages(prev => [...prev, { role: 'assistant', content: `حداکثر ${maxChars} کاراکتر در هر پیام مجاز است. پیام شما ${input.length} کاراکتر دارد.`, timestamp: new Date() }]);
      return;
    }

    if (!input.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      role: 'user',
      content: input,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }

    try {
      const reply = await sendMessageToAdvisor(input, userRole, messages, userName);
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: reply,
        timestamp: new Date()
      }]);
    } catch (err: any) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: err?.message || 'برای استفاده از مشاور آموزشی باید اشتراک فعال داشته باشید.',
        timestamp: new Date()
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleNewChat = () => {
    setMessages([{
      role: 'assistant',
      content: config.welcomeMessage,
      timestamp: new Date()
    }]);
    setInput('');
  };

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const formatTime = (date: Date) => {
    return new Date(date).toLocaleTimeString('fa-IR', {
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const charPercentage = maxChars > 0 ? Math.round((input.length / maxChars) * 100) : 0;
  const isCharWarning = charPercentage > 80;
  const isCharExceeded = maxChars > 0 && input.length > maxChars;

  return (
    <div className="adv-page" dir="rtl">
      <header className="adv-head">
        <div className="adv-head-main">
          <div className="adv-head-icon"><FiMessageSquare /></div>
          <div>
            <h1>{config.title}</h1>
            <p>{config.subtitle}</p>
          </div>
        </div>
        <div className="adv-head-actions">
          <button type="button" className="adv-new" onClick={handleNewChat}>
            <FiZap size={15} /> مکالمه جدید
          </button>
          <span className="adv-online">آنلاین</span>
        </div>
      </header>

      <div className="adv-limits">
        <span><FiMessageSquare size={14} /> باقی‌مانده: <b>{remainingMessages}</b> از {maxMessages}</span>
        <span><FiClock size={14} /> سقف هر پیام: <b>{maxChars}</b> کاراکتر</span>
        {isLimitReached && (
          <div className="adv-limit-warn">
            <FiAlertCircle size={14} />
            <span>{noPlan ? 'برای ارسال پیام باید اشتراک فعال داشته باشید.' : 'سقف پیام ماهانه کامل شده است.'}</span>
            <button type="button" onClick={() => navigate('/app')}>ارتقا اشتراک</button>
          </div>
        )}
      </div>

      <section className="adv-chat">
        <div className="adv-messages">
          {messages.map((msg, idx) => (
            <div key={idx} className={`adv-msg ${msg.role === 'user' ? 'is-user' : 'is-bot'}`}>
              <div className="adv-avatar">{msg.role === 'user' ? 'شما' : 'AI'}</div>
              <div className="adv-msg-body">
                <div className="adv-bubble">{msg.content}</div>
                <div className="adv-meta">
                  <span>{formatTime(msg.timestamp)}</span>
                  {msg.role === 'assistant' && (
                    <button type="button" onClick={() => copyToClipboard(msg.content, idx)}>
                      {copiedIndex === idx ? <FiCheck size={12} /> : <FiCopy size={12} />}
                      {copiedIndex === idx ? 'کپی شد' : 'کپی'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="adv-msg is-bot">
              <div className="adv-avatar">AI</div>
              <div className="adv-typing"><i /><i /><i /></div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="adv-composer">
          <div className="adv-input-row">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder={noPlan ? 'نیاز به اشتراک فعال' : (isLimitReached ? 'سقف پیام ماهانه کامل شده' : config.placeholder)}
              disabled={isLoading || isLimitReached}
              rows={1}
              className={isCharExceeded ? 'is-bad' : isCharWarning ? 'is-warn' : ''}
            />
            <button
              type="button"
              className="adv-send"
              onClick={handleSend}
              disabled={isLoading || !input.trim() || isLimitReached || isCharExceeded}
              aria-label="ارسال"
            >
              <FiSend size={16} />
            </button>
          </div>
          <div className="adv-char">
            <span className={isCharExceeded ? 'is-bad' : isCharWarning ? 'is-warn' : ''}>
              {input.length} / {maxChars}
            </span>
            <span>پاسخ‌ها توسط هوش مصنوعی تولید می‌شوند</span>
          </div>
        </div>
      </section>

      <style>{styles}</style>
    </div>
  );
};

const styles = `
.adv-page{max-width:860px;margin:0 auto;padding:0 0 8px;direction:rtl;color:#0f172a;min-width:0}
.adv-head{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px 16px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.adv-head-main{display:flex;align-items:center;gap:12px;min-width:0}
.adv-head-icon{width:40px;height:40px;border-radius:12px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:1.15rem}
.adv-head h1{margin:0;font-size:1.1rem}
.adv-head p{margin:2px 0 0;font-size:.8rem;color:#64748b}
.adv-head-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.adv-new{display:inline-flex;align-items:center;gap:6px;border:1px solid #e2e8f0;background:#fff;color:#334155;border-radius:10px;padding:7px 12px;font-family:inherit;font-weight:700;font-size:.8rem;cursor:pointer}
.adv-new:hover{background:#eff6ff;border-color:#bfdbfe;color:#1e40af}
.adv-online{display:inline-flex;align-items:center;gap:6px;background:#ecfdf5;color:#047857;border-radius:999px;padding:5px 10px;font-size:.72rem;font-weight:700}
.adv-online::before{content:'';width:7px;height:7px;border-radius:50%;background:#22c55e}
.adv-limits{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;font-size:.78rem;color:#64748b;margin-bottom:10px}
.adv-limits span{display:inline-flex;align-items:center;gap:6px}
.adv-limit-warn{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#fef2f2;color:#991b1b;padding:6px 10px;border-radius:10px;font-size:.75rem;font-weight:600;border:1px solid #fecaca}
.adv-limit-warn button{border:0;background:#ef4444;color:#fff;border-radius:8px;padding:4px 10px;font-family:inherit;font-weight:700;cursor:pointer}
.adv-chat{background:#fff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;min-width:0}
.adv-messages{padding:14px 14px 8px;display:flex;flex-direction:column;gap:14px}
.adv-msg{display:flex;gap:10px;align-items:flex-start}
.adv-msg.is-user{flex-direction:row-reverse}
.adv-avatar{width:32px;height:32px;border-radius:10px;background:#1e40af;color:#fff;display:flex;align-items:center;justify-content:center;font-size:.62rem;font-weight:800;flex-shrink:0}
.adv-msg.is-user .adv-avatar{background:#334155}
.adv-msg-body{max-width:min(78%, 640px);min-width:0}
.adv-bubble{padding:10px 12px;line-height:1.75;font-size:.88rem;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.adv-msg.is-bot .adv-bubble{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px 12px 12px 4px;color:#334155}
.adv-msg.is-user .adv-bubble{background:#1e40af;color:#fff;border-radius:12px 12px 4px 12px}
.adv-meta{display:flex;gap:8px;margin-top:4px;font-size:.68rem;color:#94a3b8;align-items:center}
.adv-msg.is-user .adv-meta{justify-content:flex-end}
.adv-meta button{background:none;border:0;color:#94a3b8;cursor:pointer;display:inline-flex;align-items:center;gap:4px;font-family:inherit;font-size:.68rem}
.adv-typing{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;display:flex;gap:5px;align-items:center}
.adv-typing i{width:6px;height:6px;background:#cbd5e1;border-radius:50%;animation:advBounce 1s infinite}
.adv-typing i:nth-child(2){animation-delay:.15s}
.adv-typing i:nth-child(3){animation-delay:.3s}
.adv-composer{position:sticky;bottom:0;background:#fff;border-top:1px solid #e2e8f0;padding:10px 12px 12px}
.adv-input-row{display:flex;gap:8px;align-items:flex-end}
.adv-input-row textarea{flex:1;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;font-size:.88rem;font-family:inherit;resize:none;direction:rtl;min-height:44px;max-height:140px;outline:none;line-height:1.6}
.adv-input-row textarea:focus{border-color:#1e40af;background:#fff}
.adv-input-row textarea.is-warn{border-color:#f59e0b}
.adv-input-row textarea.is-bad{border-color:#ef4444}
.adv-input-row textarea:disabled{opacity:.55}
.adv-send{width:44px;height:44px;border:0;border-radius:12px;background:#1e40af;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
.adv-send:disabled{background:#cbd5e1;cursor:not-allowed}
.adv-char{display:flex;justify-content:space-between;gap:8px;margin-top:6px;font-size:.7rem;color:#94a3b8}
.adv-char .is-warn{color:#d97706;font-weight:700}
.adv-char .is-bad{color:#dc2626;font-weight:700}
@keyframes advBounce{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-6px)}}
@media(max-width:640px){
  .adv-head h1{font-size:1rem}
  .adv-msg-body{max-width:calc(100% - 42px)}
  .adv-bubble{font-size:.84rem;padding:9px 11px}
  .adv-composer{padding:8px 10px 10px}
}
`;

export default AdvisorPage;
