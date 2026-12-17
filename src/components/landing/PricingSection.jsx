import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ArrowUpRight } from 'lucide-react';
import AnimatedHeading from './AnimatedHeading';
import ScrollReveal from './ScrollReveal';

const PricingSection = ({ getAppUrl = (p) => p }) => {
    const { t, i18n } = useTranslation();

    const plans = [
        {
            id: 'starter',
            name: t('landing.pricing.starter.name', 'Starter'),
            desc: t('landing.pricing.starter.desc', 'Для малого бизнеса'),
            price: t('landing.pricing.starter.price', 'Бесплатно'),
            period: t('landing.pricing.starter.period', '14 дней'),
            features: [
                t('landing.pricing.starter.f1', 'До 5 пользователей'),
                t('landing.pricing.starter.f2', 'Базовые модули (Dashboard)'),
                t('landing.pricing.starter.f3', 'Стандартная поддержка'),
                t('landing.pricing.starter.f4', 'Базовая аналитика')
            ],
            popular: false,
            btn: t('landing.pricing.starter.btn', 'Начать бесплатно')
        },
        {
            id: 'pro',
            name: t('landing.pricing.pro.name', 'Pro'),
            desc: t('landing.pricing.pro.desc', 'Для растущих компаний'),
            price: '$49',
            period: t('landing.pricing.pro.period', '/ мес'),
            features: [
                t('landing.pricing.pro.f1', 'До 20 пользователей'),
                t('landing.pricing.pro.f2', 'Все отраслевые модули'),
                t('landing.pricing.pro.f3', 'Приоритетная поддержка 24/7'),
                t('landing.pricing.pro.f4', 'Продвинутая аналитика и отчеты'),
                t('landing.pricing.pro.f5', 'Интеграция по API')
            ],
            popular: true,
            btn: t('landing.pricing.pro.btn', 'Попробовать Pro')
        },
        {
            id: 'enterprise',
            name: t('landing.pricing.enterprise.name', 'Enterprise'),
            desc: t('landing.pricing.enterprise.desc', 'Для крупных сетей'),
            price: t('landing.pricing.enterprise.price', 'По запросу'),
            period: '',
            features: [
                t('landing.pricing.enterprise.f1', 'Неограниченно пользователей'),
                t('landing.pricing.enterprise.f2', 'Кастомные модули'),
                t('landing.pricing.enterprise.f3', 'Персональный менеджер'),
                t('landing.pricing.enterprise.f4', 'Установка на ваш сервер (On-premise)'),
                t('landing.pricing.enterprise.f5', 'SLA 99.9%')
            ],
            popular: false,
            btn: t('landing.pricing.enterprise.btn', 'Связаться с нами')
        }
    ];

    return (
        <section id="pricing" className="py-24 lg:py-32 px-6 bg-[#FFFEFD] border-t border-[#E5E5E5]">
            <div className="max-w-7xl mx-auto">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-16" key={i18n.language}>
                    <div className="max-w-2xl">
                        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#080D10] mb-4 animate-text-flip">
                            <span className="text-[#FF7A00]">05 /</span>
                            <span>{t('landing.nav.pricing', 'Pricing')}</span>
                        </div>
                        <AnimatedHeading
                            as="h2"
                            key={`pricing-h2-${i18n.language}`}
                            text={t('landing.pricing.title', 'Простые и прозрачные цены')}
                            className="phn-display text-4xl sm:text-5xl font-bold tracking-[-0.03em] text-[#080D10] leading-[1.12]"
                        />
                    </div>
                    <p className="text-base sm:text-lg text-[#525860] max-w-md leading-relaxed animate-text-flip" style={{ animationDelay: '0.08s' }}>
                        {t('landing.pricing.subtitle', 'Выберите план, который идеально подходит для вашего бизнеса. Все планы включают 14 дней бесплатного периода.')}
                    </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                    {plans.map((plan, idx) => (
                        <ScrollReveal
                            key={`${plan.id}-${i18n.language}`}
                            variant="scale"
                            delay={idx * 0.1}
                            className="flex"
                        >
                            <div
                                className={`w-full rounded-3xl p-8 md:p-10 transition-all duration-300 flex flex-col justify-between ${
                                    plan.popular
                                        ? 'bg-[#080D10] text-white border border-[#080D10] shadow-2xl'
                                        : 'bg-[#FFFFFF] text-[#080D10] border border-[#E5E5E5] hover:border-[#080D10]'
                                }`}
                            >
                            <div>
                                <div className="flex items-center justify-between gap-3 mb-4">
                                    <h3 className={`phn-display text-2xl font-bold ${plan.popular ? 'text-white' : 'text-[#080D10]'}`}>
                                        {plan.name}
                                    </h3>
                                    {plan.popular && (
                                        <span className="bg-[#FF7A00] text-white text-[10px] font-bold uppercase tracking-[0.14em] px-3 py-1 rounded-full">
                                            {t('landing.pricing.popular', 'Самый популярный')}
                                        </span>
                                    )}
                                </div>
                                <p className={`text-sm mb-8 ${plan.popular ? 'text-[#A1A8B0]' : 'text-[#525860]'}`}>
                                    {plan.desc}
                                </p>

                                <div className={`pb-8 mb-8 border-b flex items-baseline gap-2 ${plan.popular ? 'border-[#272727]' : 'border-[#E5E5E5]'}`}>
                                    <span className={`phn-display text-4xl sm:text-5xl font-bold tracking-[-0.03em] ${plan.popular ? 'text-white' : 'text-[#080D10]'}`}>
                                        {plan.price}
                                    </span>
                                    {plan.period && (
                                        <span className={`text-sm font-medium ${plan.popular ? 'text-[#A1A8B0]' : 'text-[#64748B]'}`}>
                                            {plan.period}
                                        </span>
                                    )}
                                </div>

                                <ul className="space-y-4 mb-10">
                                    {plan.features.map((feat, i) => (
                                        <li key={i} className="flex items-start gap-3">
                                            <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                                                plan.popular
                                                    ? 'bg-[#FF7A00]/20 text-[#FF7A00]'
                                                    : 'bg-[#F8F8F8] border border-[#E5E5E5] text-[#080D10]'
                                            }`}>
                                                <Check className="w-3 h-3" />
                                            </span>
                                            <span className={`text-sm leading-relaxed ${plan.popular ? 'text-[#E5E5E5]' : 'text-[#525860]'}`}>
                                                {feat}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <a
                                href={getAppUrl('/auth')}
                                className={`group w-full py-3.5 px-6 rounded-full font-semibold text-sm flex items-center justify-between transition-all ${
                                    plan.popular
                                        ? 'bg-[#FF7A00] text-white hover:bg-[#E86F00]'
                                        : 'bg-[#080D10] text-white hover:bg-[#FF7A00]'
                                }`}
                            >
                                <span>{plan.btn}</span>
                                <span className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                                    plan.popular ? 'bg-[#080D10] text-white' : 'bg-white/15 text-white'
                                }`}>
                                    <ArrowUpRight className="w-4 h-4" />
                                </span>
                            </a>
                            </div>
                        </ScrollReveal>
                    ))}
                </div>
            </div>
        </section>
    );
};

export default PricingSection;
