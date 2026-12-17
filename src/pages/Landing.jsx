import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
    Utensils, ShoppingCart, Package, Stethoscope,
    GraduationCap, Truck, Wallet, PhoneCall, Globe,
    Users, Menu, X, ArrowRight, ArrowUpRight,
    Zap, Layers, Smartphone, UserPlus, LayoutDashboard
} from 'lucide-react';
import { useUser } from '../core/UserContext';
import HeroDashboardMockup from '../components/landing/HeroDashboardMockup';
import ModulesShowcaseMockup from '../components/landing/ModulesShowcaseMockup';
import PricingSection from '../components/landing/PricingSection';
import ServicesSection from '../components/landing/ServicesSection';
import AnimatedHeading from '../components/landing/AnimatedHeading';
import ScrollReveal from '../components/landing/ScrollReveal';

const Landing = () => {
    const { t, i18n } = useTranslation();
    const { profile, loading, modulesLoading, needsOnboarding } = useUser();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [scrollY, setScrollY] = useState(0);
    const [scrollProgress, setScrollProgress] = useState(0);
    const [activeWidget, setActiveWidget] = useState({
        icon: Zap,
        value: '12+',
        label: 'ACTIVE MODULES',
        color: 'bg-[#FF7A00]'
    });

    const getAppUrl = (path) => {
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            return path;
        }
        return `https://saas.digitall.llc${path}`;
    };

    useEffect(() => {
        let ticking = false;
        const updateScroll = () => {
            const y = window.scrollY;
            const docHeight = document.documentElement.scrollHeight - window.innerHeight;
            setScrolled(y > 20);
            setScrollY(y);
            setScrollProgress(docHeight > 0 ? Math.min(y / docHeight, 1) : 0);
            ticking = false;
        };
        const handleScroll = () => {
            if (!ticking) {
                requestAnimationFrame(updateScroll);
                ticking = true;
            }
        };
        updateScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const modules = [
        { id: 'restaurant', icon: Utensils },
        { id: 'retail', icon: ShoppingCart },
        { id: 'warehouse', icon: Package },
        { id: 'dental', icon: Stethoscope },
        { id: 'education', icon: GraduationCap },
        { id: 'fleet', icon: Truck },
        { id: 'finance', icon: Wallet },
        { id: 'callCenter', icon: PhoneCall },
        { id: 'integrations', icon: Globe },
        { id: 'crm', icon: Users }
    ];

    const whyItems = [
        { id: 'modular', num: '01', icon: Layers },
        { id: 'multilingual', num: '02', icon: Globe },
        { id: 'mobile', num: '03', icon: Smartphone }
    ];

    const steps = [
        { num: '01', id: 1, icon: UserPlus },
        { num: '02', id: 2, icon: Layers },
        { num: '03', id: 3, icon: LayoutDashboard }
    ];

    return (
        <div
            className="min-h-screen bg-[#FFFEFD] text-[#080D10] overflow-x-hidden selection:bg-[#FF7A00] selection:text-white"
            style={{ fontFamily: "'Albert Sans', sans-serif" }}
        >
            {/* Scroll Progress Bar */}
            <div
                className="fixed top-0 left-0 right-0 h-[3px] z-[60] pointer-events-none origin-left bg-gradient-to-r from-[#FF7A00] via-[#FF9E44] to-[#FF3D2E]"
                style={{ transform: `scaleX(${scrollProgress})` }}
            />

            {/* Navbar */}
            <nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
                scrolled || isMenuOpen
                    ? 'bg-[#FFFEFD]/95 backdrop-blur-xl border-b border-[#E5E5E5] py-3.5'
                    : 'bg-[#FFFEFD]/80 backdrop-blur-md border-b border-transparent py-5'
            }`}>
                <div className="max-w-7xl mx-auto px-6 flex items-center justify-between">
                    <div className="flex items-center gap-12">
                        <Link to="/" className="flex items-center gap-2.5 group">
                            <div className="phn-display text-2xl font-extrabold tracking-[-0.04em] transition-transform group-hover:scale-[1.02]">
                                <span className="text-[#080D10]">digitall</span>
                                <span className="text-[#FF7A00]">.llc</span>
                            </div>
                        </Link>

                        <div className="hidden md:flex items-center gap-8">
                            <a href="#features" key={`modules-${i18n.language}`} className="text-sm font-medium text-[#525860] hover:text-[#080D10] transition-colors animate-text-flip" style={{ animationDelay: '0.05s' }}>
                                {t('landing.nav.modules')}
                            </a>
                            <a href="#services" key={`services-${i18n.language}`} className="text-sm font-medium text-[#525860] hover:text-[#080D10] transition-colors animate-text-flip" style={{ animationDelay: '0.1s' }}>
                                {t('services.title') || 'Услуги'}
                            </a>
                            <a href="#how" key={`how-${i18n.language}`} className="text-sm font-medium text-[#525860] hover:text-[#080D10] transition-colors animate-text-flip" style={{ animationDelay: '0.15s' }}>
                                {t('landing.nav.howItWorks')}
                            </a>
                            <a href="#pricing" key={`pricing-${i18n.language}`} className="text-sm font-medium text-[#525860] hover:text-[#080D10] transition-colors animate-text-flip" style={{ animationDelay: '0.2s' }}>
                                {t('landing.nav.pricing')}
                            </a>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 md:gap-5">
                        <div className="flex items-center gap-1 bg-[#F8F8F8] border border-[#E5E5E5] p-1 rounded-full">
                            {['az', 'ru', 'en'].map((lang) => (
                                <button
                                    key={lang}
                                    onClick={() => i18n.changeLanguage(lang)}
                                    className={`text-[11px] font-bold uppercase px-2.5 py-1 rounded-full transition-all ${
                                        i18n.language === lang
                                            ? 'bg-[#080D10] text-white'
                                            : 'text-[#64748B] hover:text-[#080D10]'
                                    }`}
                                >
                                    {lang}
                                </button>
                            ))}
                        </div>

                        <div className="hidden md:block h-4 w-px bg-[#E5E5E5]"></div>

                        <div className="hidden md:flex items-center gap-5">
                            {!profile ? (
                                <div className="flex items-center gap-4">
                                    <a href={getAppUrl('/auth')} className="text-sm font-semibold text-[#080D10] hover:text-[#FF7A00] transition-colors">
                                        {t('landing.nav.login', 'Вход')}
                                    </a>
                                    <a
                                        href={getAppUrl('/auth')}
                                        className="group inline-flex items-center gap-2.5 bg-[#080D10] text-white pl-5 pr-2 py-2 rounded-full font-semibold text-sm hover:bg-[#1F2122] transition-all"
                                    >
                                        <span>{t('landing.hero.cta.start', 'Начать')}</span>
                                        <span className="w-7 h-7 rounded-full bg-[#FF7A00] flex items-center justify-center transition-transform group-hover:rotate-45">
                                            <ArrowUpRight className="w-4 h-4 text-white" />
                                        </span>
                                    </a>
                                </div>
                            ) : (
                                <a
                                    href={getAppUrl(needsOnboarding ? '/modules' : '/dashboard')}
                                    className="group inline-flex items-center gap-2.5 bg-[#080D10] text-white pl-5 pr-2 py-2 rounded-full font-semibold text-sm hover:bg-[#1F2122] transition-all"
                                >
                                    <span>{t('landing.nav.dashboard') || 'Dashboard'}</span>
                                    <span className="w-7 h-7 rounded-full bg-[#FF7A00] flex items-center justify-center transition-transform group-hover:rotate-45">
                                        <ArrowUpRight className="w-4 h-4 text-white" />
                                    </span>
                                </a>
                            )}
                        </div>

                        <button
                            className="md:hidden w-10 h-10 rounded-full border border-[#E5E5E5] bg-[#FFFFFF] flex items-center justify-center text-[#080D10]"
                            onClick={() => setIsMenuOpen(!isMenuOpen)}
                        >
                            {isMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                        </button>
                    </div>
                </div>

                {/* Mobile Menu Panel */}
                <div className={`md:hidden overflow-hidden transition-all duration-300 ease-in-out ${
                    isMenuOpen ? 'max-h-[100vh] opacity-100 border-t border-[#E5E5E5] mt-3 py-6 px-6 bg-[#FFFEFD]' : 'max-h-0 opacity-0 pointer-events-none'
                }`}>
                    <div className="flex flex-col gap-6">
                        <div className="flex flex-col gap-1">
                            <a
                                href="#features"
                                onClick={() => setIsMenuOpen(false)}
                                className="text-lg font-semibold text-[#080D10] hover:text-[#FF7A00] transition-colors py-3 border-b border-[#E5E5E5]"
                            >
                                {t('landing.nav.modules')}
                            </a>
                            <a
                                href="#services"
                                onClick={() => setIsMenuOpen(false)}
                                className="text-lg font-semibold text-[#080D10] hover:text-[#FF7A00] transition-colors py-3 border-b border-[#E5E5E5]"
                            >
                                {t('services.title') || 'Услуги'}
                            </a>
                            <a
                                href="#how"
                                onClick={() => setIsMenuOpen(false)}
                                className="text-lg font-semibold text-[#080D10] hover:text-[#FF7A00] transition-colors py-3 border-b border-[#E5E5E5]"
                            >
                                {t('landing.nav.howItWorks')}
                            </a>
                            <a
                                href="#pricing"
                                onClick={() => setIsMenuOpen(false)}
                                className="text-lg font-semibold text-[#080D10] hover:text-[#FF7A00] transition-colors py-3 border-b border-[#E5E5E5]"
                            >
                                {t('landing.nav.pricing')}
                            </a>
                        </div>

                        <div className="pt-2 flex flex-col gap-3">
                            {!profile ? (
                                <>
                                    <a
                                        href={getAppUrl('/auth')}
                                        onClick={() => setIsMenuOpen(false)}
                                        className="w-full py-3.5 rounded-full border border-[#E5E5E5] text-center font-semibold text-[#080D10] hover:border-[#080D10] transition-all"
                                    >
                                        {t('landing.nav.login', 'Вход')}
                                    </a>
                                    <a
                                        href={getAppUrl('/auth')}
                                        onClick={() => setIsMenuOpen(false)}
                                        className="w-full py-3.5 rounded-full bg-[#080D10] text-center font-semibold text-white hover:bg-[#FF7A00] transition-all"
                                    >
                                        {t('landing.hero.cta.start', 'Начать')}
                                    </a>
                                </>
                            ) : (
                                <a
                                    href={getAppUrl(needsOnboarding ? '/modules' : '/dashboard')}
                                    onClick={() => setIsMenuOpen(false)}
                                    className="w-full py-3.5 rounded-full bg-[#080D10] text-center font-semibold text-white hover:bg-[#FF7A00] transition-all"
                                >
                                    {t('landing.nav.dashboard') || 'Dashboard'}
                                </a>
                            )}
                        </div>
                    </div>
                </div>
            </nav>

            {/* Hero Section */}
            <section className="relative pt-32 pb-20 lg:pt-44 lg:pb-28 px-6 border-b border-[#E5E5E5] overflow-hidden">
                <div
                    className="absolute inset-0 pointer-events-none opacity-45"
                    style={{
                        backgroundImage: 'linear-gradient(to right, #E5E5E5 1px, transparent 1px), linear-gradient(to bottom, #E5E5E5 1px, transparent 1px)',
                        backgroundSize: '64px 64px',
                        maskImage: 'radial-gradient(ellipse 80% 70% at 50% 20%, black 40%, transparent 100%)',
                        WebkitMaskImage: 'radial-gradient(ellipse 80% 70% at 50% 20%, black 40%, transparent 100%)'
                    }}
                ></div>

                <div className="max-w-7xl mx-auto relative z-10">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
                        <div className="lg:col-span-6 space-y-8" key={i18n.language}>
                            <div className="inline-flex items-center gap-2.5 bg-[#F8F8F8] border border-[#E5E5E5] px-4 py-2 rounded-full text-xs font-bold uppercase tracking-[0.14em] text-[#080D10] animate-text-flip">
                                <span className="w-2 h-2 rounded-full bg-[#FF7A00]"></span>
                                <span>{t('landing.hero.badge')}</span>
                            </div>

                            <AnimatedHeading
                                as="h1"
                                immediate
                                key={`hero-h1-${i18n.language}`}
                                text={t('landing.hero.title')}
                                highlight={t('landing.hero.highlight')}
                                className="phn-display text-5xl sm:text-6xl lg:text-[68px] font-bold tracking-[-0.035em] leading-[1.06] text-[#080D10]"
                            />

                            <p
                                className="text-lg sm:text-xl text-[#525860] font-normal max-w-xl leading-relaxed animate-text-flip"
                                style={{ animationDelay: '0.16s' }}
                            >
                                {t('landing.hero.subtitle')}
                            </p>

                            <div className="flex flex-wrap items-center gap-4 pt-2 animate-text-flip" style={{ animationDelay: '0.24s' }}>
                                <a
                                    href={getAppUrl(profile ? (needsOnboarding ? '/modules' : '/dashboard') : '/auth')}
                                    className="group inline-flex items-center gap-4 bg-[#080D10] text-white pl-7 pr-2.5 py-2.5 rounded-full font-semibold text-base hover:bg-[#1F2122] transition-all"
                                >
                                    <span>{profile ? (t('landing.nav.dashboard') || 'Dashboard') : t('landing.hero.cta.start')}</span>
                                    <span className="w-10 h-10 rounded-full bg-[#FF7A00] flex items-center justify-center transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                                        <ArrowUpRight className="w-5 h-5 text-white" />
                                    </span>
                                </a>
                                <a
                                    href="#features"
                                    className="inline-flex items-center gap-2 bg-[#FFFFFF] text-[#080D10] border border-[#E5E5E5] px-7 py-4 rounded-full font-semibold text-base hover:border-[#080D10] transition-all"
                                >
                                    {t('landing.hero.cta.explore')}
                                </a>
                            </div>
                        </div>

                        <div className="lg:col-span-6 relative">
                            <div
                                className="relative rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-2 shadow-[0_24px_60px_-15px_rgba(8,13,16,0.12)] transition-transform duration-150 ease-out will-change-transform"
                                style={{
                                    transform: `perspective(1200px) translateY(${Math.min(scrollY * 0.06, 28)}px) rotateX(${Math.min(scrollY * 0.012, 4)}deg)`
                                }}
                            >
                                <HeroDashboardMockup onHoverItem={(data) => setActiveWidget(data || {
                                    icon: Zap,
                                    value: '12+',
                                    label: 'ACTIVE MODULES',
                                    color: 'bg-[#FF7A00]'
                                })} />
                            </div>

                            {/* Floating Stat Card */}
                            <div
                                className="hidden sm:flex absolute -bottom-6 -left-6 bg-[#080D10] text-white p-4 pr-6 rounded-2xl border border-[#272727] shadow-2xl items-center gap-4 animate-float z-20 will-change-transform"
                                style={{
                                    marginBottom: `${Math.min(scrollY * 0.04, 24)}px`
                                }}
                            >
                                <div className="w-12 h-12 rounded-xl bg-[#FF7A00] flex items-center justify-center text-white shrink-0">
                                    <activeWidget.icon className={`w-6 h-6 ${activeWidget.icon === Zap ? 'fill-white' : ''}`} />
                                </div>
                                <div>
                                    <div className="phn-display text-2xl font-bold text-white leading-none mb-1 transition-all">{activeWidget.value}</div>
                                    <div className="text-[10px] font-bold text-[#A1A8B0] uppercase tracking-[0.14em]">{activeWidget.label}</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Modules Grid */}
            <section id="features" className="py-24 lg:py-28 px-6 bg-[#F8F8F8] border-b border-[#E5E5E5]">
                <div className="max-w-7xl mx-auto">
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14" key={i18n.language}>
                        <div className="max-w-2xl">
                            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#080D10] mb-4 animate-text-flip">
                                <span className="text-[#FF7A00]">01 /</span>
                                <span>{t('landing.nav.modules')}</span>
                            </div>
                            <AnimatedHeading
                                as="h2"
                                key={`features-h2-${i18n.language}`}
                                text={t('landing.features.title')}
                                className="phn-display text-4xl sm:text-5xl font-bold tracking-[-0.03em] text-[#080D10] leading-[1.12]"
                            />
                        </div>
                        <p className="text-base sm:text-lg text-[#525860] max-w-md leading-relaxed animate-text-flip" style={{ animationDelay: '0.16s' }}>
                            {t('landing.features.subtitle')}
                        </p>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 md:gap-5">
                        {modules.map((module, idx) => (
                            <ScrollReveal
                                key={`${module.id}-${i18n.language}`}
                                variant="up"
                                delay={(idx % 5) * 0.07}
                                className="flex"
                            >
                                <div className="w-full relative group bg-[#FFFFFF] p-5 md:p-6 rounded-2xl border border-[#E5E5E5] hover:bg-[#080D10] hover:border-[#080D10] hover:-translate-y-1.5 hover:shadow-[0_20px_45px_-15px_rgba(8,13,16,0.25)] transition-all duration-300 flex flex-col justify-between overflow-hidden">
                                    <div className="absolute -right-10 -top-10 w-28 h-28 rounded-full bg-[#FF7A00] blur-[55px] opacity-0 group-hover:opacity-25 transition-opacity duration-500 pointer-events-none"></div>

                                    <div className="relative z-10">
                                        <div className="flex items-center justify-between mb-6">
                                            <div className="w-11 h-11 rounded-xl bg-[#F8F8F8] border border-[#E5E5E5] flex items-center justify-center text-[#080D10] group-hover:bg-[#FF7A00] group-hover:border-[#FF7A00] group-hover:text-white transition-all duration-300">
                                                <module.icon className="w-5 h-5" />
                                            </div>
                                            <span className="phn-display text-sm font-bold text-[#94A3B8] group-hover:text-[#FF7A00] transition-colors">
                                                {String(idx + 1).padStart(2, '0')}
                                            </span>
                                        </div>
                                        <h3 className="phn-display text-base md:text-lg font-bold text-[#080D10] group-hover:text-white mb-1.5 leading-snug transition-colors">
                                            {t(`${module.id}.title`)}
                                        </h3>
                                        <p className="text-xs md:text-sm text-[#525860] group-hover:text-[#A1A8B0] leading-relaxed line-clamp-2 transition-colors">
                                            {t(`${module.id}.subtitle`)}
                                        </p>
                                    </div>

                                    <div className="relative z-10 mt-5 pt-3 border-t border-[#F0EFEF] group-hover:border-[#272727] transition-colors">
                                        <div className="h-[2px] w-0 group-hover:w-full bg-[#FF7A00] transition-all duration-500 rounded-full"></div>
                                    </div>
                                </div>
                            </ScrollReveal>
                        ))}
                    </div>
                </div>
            </section>

            {/* Why Us Section */}
            <section className="py-24 lg:py-32 px-6 bg-[#FFFEFD] border-b border-[#E5E5E5] overflow-hidden">
                <div className="max-w-7xl mx-auto">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-14 lg:gap-16 items-center">
                        <div className="lg:col-span-6 relative">
                            <ScrollReveal variant="left">
                                <div className="rounded-2xl border border-[#E5E5E5] bg-[#F8F8F8] p-3">
                                    <ModulesShowcaseMockup />
                                </div>
                            </ScrollReveal>
                        </div>

                        <div className="lg:col-span-6 space-y-10" key={i18n.language}>
                            <div>
                                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#080D10] mb-4 animate-text-flip">
                                    <span className="text-[#FF7A00]">02 /</span>
                                    <span>MERKEZ PLATFORM</span>
                                </div>
                                <AnimatedHeading
                                    as="h2"
                                    key={`why-h2-${i18n.language}`}
                                    text={t('landing.why.title')}
                                    className="phn-display text-4xl sm:text-5xl font-bold tracking-[-0.03em] text-[#080D10] leading-[1.12] mb-5"
                                />
                                <p className="text-lg text-[#525860] leading-relaxed animate-text-flip" style={{ animationDelay: '0.08s' }}>
                                    {t('landing.why.subtitle')}
                                </p>
                            </div>

                            <div className="divide-y divide-[#E5E5E5] border-t border-b border-[#E5E5E5]">
                                {whyItems.map((item, idx) => (
                                    <ScrollReveal
                                        key={`${item.id}-${i18n.language}`}
                                        variant="right"
                                        delay={idx * 0.1}
                                    >
                                        <div className="py-6 flex gap-5 group">
                                            <div className="w-12 h-12 rounded-xl bg-[#F8F8F8] border border-[#E5E5E5] flex items-center justify-center shrink-0 text-[#080D10] group-hover:bg-[#080D10] group-hover:text-[#FF7A00] transition-colors">
                                                <item.icon className="w-5 h-5" />
                                            </div>
                                            <div className="flex-1">
                                                <div className="flex items-center justify-between mb-1">
                                                    <h4 className="phn-display text-xl font-bold text-[#080D10]">
                                                        {t(`landing.why.${item.id}.title`)}
                                                    </h4>
                                                    <span className="text-xs font-bold text-[#FF7A00]">{item.num}</span>
                                                </div>
                                                <p className="text-sm sm:text-base text-[#525860] leading-relaxed">
                                                    {t(`landing.why.${item.id}.desc`)}
                                                </p>
                                            </div>
                                        </div>
                                    </ScrollReveal>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Services Section */}
            <ServicesSection />

            {/* How It Works (Dark Obsidian Section) */}
            <section id="how" className="py-24 lg:py-32 px-6 bg-[#080D10] text-white relative overflow-hidden">
                <div
                    className="absolute inset-0 pointer-events-none opacity-25"
                    style={{
                        backgroundImage: 'linear-gradient(to right, #272727 1px, transparent 1px), linear-gradient(to bottom, #272727 1px, transparent 1px)',
                        backgroundSize: '72px 72px'
                    }}
                ></div>

                <div className="max-w-7xl mx-auto relative z-10">
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-16" key={i18n.language}>
                        <div>
                            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#A1A8B0] mb-4 animate-text-flip">
                                <span className="text-[#FF7A00]">04 /</span>
                                <span>{t('landing.nav.howItWorks')}</span>
                            </div>
                            <AnimatedHeading
                                as="h2"
                                key={`how-h2-${i18n.language}`}
                                text={t('landing.how.title')}
                                className="phn-display text-4xl sm:text-5xl font-bold tracking-[-0.03em] text-white leading-[1.12]"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {steps.map((step, idx) => (
                            <ScrollReveal
                                key={`${step.num}-${i18n.language}`}
                                variant="scale"
                                delay={idx * 0.12}
                                className="flex"
                            >
                                <div className="w-full bg-[#121A1F] border border-[#272727] hover:border-[#FF7A00]/60 p-8 rounded-2xl transition-all duration-300 group flex flex-col justify-between">
                                    <div>
                                        <div className="flex items-center justify-between mb-10">
                                            <div className="w-12 h-12 rounded-xl bg-[#1F2122] border border-[#272727] flex items-center justify-center text-[#FF7A00] group-hover:bg-[#FF7A00] group-hover:text-white transition-all">
                                                <step.icon className="w-5 h-5" />
                                            </div>
                                            <span className="phn-display text-4xl font-bold text-[#272727] group-hover:text-[#FF7A00] transition-colors">
                                                {step.num}
                                            </span>
                                        </div>
                                        <h3 className="phn-display text-2xl font-bold text-white mb-3">
                                            {t(`landing.how.step${step.id}.title`)}
                                        </h3>
                                        <p className="text-[#A1A8B0] leading-relaxed text-sm sm:text-base">
                                            {t(`landing.how.step${step.id}.desc`)}
                                        </p>
                                    </div>
                                </div>
                            </ScrollReveal>
                        ))}
                    </div>
                </div>
            </section>

            {/* Pricing Section */}
            <PricingSection getAppUrl={getAppUrl} />

            {/* CTA Section */}
            <section className="py-20 px-6 bg-[#FFFEFD]">
                <div className="max-w-7xl mx-auto">
                    <ScrollReveal variant="scale">
                        <div className="bg-[#080D10] rounded-3xl p-10 md:p-16 lg:p-20 text-white relative overflow-hidden border border-[#272727]" key={i18n.language}>
                            <div className="absolute -right-24 -top-24 w-96 h-96 bg-[#FF7A00] rounded-full blur-[140px] opacity-20 pointer-events-none"></div>

                            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-10">
                                <div className="max-w-2xl">
                                    <AnimatedHeading
                                        as="h2"
                                        key={`cta-h2-${i18n.language}`}
                                        text={t('landing.cta.title')}
                                        className="phn-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-[-0.03em] leading-[1.08] mb-5"
                                    />
                                    <p className="text-[#A1A8B0] text-lg sm:text-xl leading-relaxed">
                                        {t('landing.cta.subtitle')}
                                    </p>
                                </div>

                                <div className="shrink-0">
                                    <a
                                        href={getAppUrl(profile ? (needsOnboarding ? '/modules' : '/dashboard') : '/auth')}
                                        className="group inline-flex items-center gap-4 bg-[#FF7A00] text-white pl-8 pr-3 py-3 rounded-full font-bold text-lg hover:bg-[#E86F00] transition-all shadow-lg shadow-[#FF7A00]/20"
                                    >
                                        <span>{profile ? (t('landing.nav.dashboard') || 'Dashboard') : t('landing.hero.cta.start')}</span>
                                        <span className="w-11 h-11 rounded-full bg-[#080D10] flex items-center justify-center transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                                            <ArrowUpRight className="w-5 h-5 text-white" />
                                        </span>
                                    </a>
                                </div>
                            </div>
                        </div>
                    </ScrollReveal>
                </div>
            </section>

            {/* Footer */}
            <footer className="bg-[#FFFEFD] border-t border-[#E5E5E5] py-16 px-6">
                <div className="max-w-7xl mx-auto">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-12">
                        <div className="col-span-1 md:col-span-2 space-y-4">
                            <div className="phn-display text-2xl font-extrabold tracking-[-0.04em]">
                                <span className="text-[#080D10]">digitall</span>
                                <span className="text-[#FF7A00]">.llc</span>
                            </div>
                            <p className="text-[#525860] max-w-sm text-sm leading-relaxed animate-text-flip" key={i18n.language}>
                                {t('landing.footer.desc')}
                            </p>
                        </div>

                        <div key={`footer-plat-${i18n.language}`}>
                            <h5 className="font-bold text-xs uppercase tracking-[0.16em] text-[#94A3B8] mb-5 animate-text-flip">
                                {t('landing.footer.platform', 'Platforma')}
                            </h5>
                            <ul className="space-y-3">
                                <li><a href="#features" className="text-sm font-medium text-[#080D10] hover:text-[#FF7A00] transition-colors">{t('landing.nav.modules')}</a></li>
                                <li><a href="#services" className="text-sm font-medium text-[#080D10] hover:text-[#FF7A00] transition-colors">{t('services.title') || 'Услуги'}</a></li>
                                <li><a href="#how" className="text-sm font-medium text-[#080D10] hover:text-[#FF7A00] transition-colors">{t('landing.nav.howItWorks')}</a></li>
                                <li><a href="#pricing" className="text-sm font-medium text-[#080D10] hover:text-[#FF7A00] transition-colors">{t('landing.nav.pricing')}</a></li>
                            </ul>
                        </div>

                        <div key={`footer-cont-${i18n.language}`}>
                            <h5 className="font-bold text-xs uppercase tracking-[0.16em] text-[#94A3B8] mb-5 animate-text-flip">
                                {t('landing.footer.contact', 'Əlaqə')}
                            </h5>
                            <ul className="space-y-3">
                                <li><a href="mailto:info@digitall.llc" className="text-sm font-medium text-[#080D10] hover:text-[#FF7A00] transition-colors">info@digitall.llc</a></li>
                                <li><a href="#" className="text-sm font-medium text-[#080D10] hover:text-[#FF7A00] transition-colors">WhatsApp</a></li>
                            </ul>
                        </div>
                    </div>

                    <div className="mt-16 pt-8 border-t border-[#E5E5E5] flex flex-col md:flex-row justify-between items-center gap-4" key={i18n.language}>
                        <div className="text-[#64748B] text-sm animate-text-flip">
                            © {new Date().getFullYear()} Merkez CRM. {t('landing.footer.rights', 'Все права защищены.')}
                        </div>
                        <div className="flex gap-6 animate-text-flip" style={{ animationDelay: '0.1s' }}>
                            <a href="#" className="text-sm font-medium text-[#64748B] hover:text-[#080D10] transition-colors">{t('landing.footer.privacy', 'Privacy Policy')}</a>
                            <a href="#" className="text-sm font-medium text-[#64748B] hover:text-[#080D10] transition-colors">{t('landing.footer.terms', 'Terms of Service')}</a>
                        </div>
                    </div>
                </div>
            </footer>

            <style>{`
                .phn-display {
                    font-family: 'Bricolage Grotesque', sans-serif;
                }
                .phn-word {
                    display: inline-block;
                    overflow: hidden;
                    vertical-align: bottom;
                    padding-bottom: 0.06em;
                    margin-bottom: -0.06em;
                }
                .phn-word > span {
                    display: inline-block;
                    transform: translateY(105%);
                    opacity: 0;
                    transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.45s cubic-bezier(0.22, 1, 0.36, 1);
                }
                .phn-reveal.visible .phn-word > span {
                    transform: translateY(0);
                    opacity: 1;
                }
                .phn-sr {
                    opacity: 0;
                    filter: blur(6px);
                    transition: opacity 0.75s cubic-bezier(0.16, 1, 0.3, 1),
                                transform 0.75s cubic-bezier(0.16, 1, 0.3, 1),
                                filter 0.75s cubic-bezier(0.16, 1, 0.3, 1);
                    will-change: opacity, transform, filter;
                }
                .phn-sr-up { transform: translateY(36px); }
                .phn-sr-scale { transform: translateY(28px) scale(0.95); }
                .phn-sr-left { transform: translateX(-36px); }
                .phn-sr-right { transform: translateX(36px); }
                .phn-sr.visible {
                    opacity: 1;
                    filter: blur(0);
                    transform: translate3d(0, 0, 0) scale(1);
                }
                @keyframes float {
                    0%, 100% { transform: translateY(0px); }
                    50% { transform: translateY(-12px); }
                }
                .animate-float {
                    animation: float 6s ease-in-out infinite;
                }
                @keyframes textFlip {
                    0% {
                        opacity: 0;
                        transform: translateY(10px);
                    }
                    100% {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }
                .animate-text-flip {
                    animation: textFlip 0.45s cubic-bezier(0.16, 1, 0.3, 1) both;
                }
            `}</style>
        </div>
    );
};

export default Landing;
