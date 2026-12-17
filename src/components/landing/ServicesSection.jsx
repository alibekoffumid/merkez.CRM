import React from 'react';
import { useTranslation } from 'react-i18next';
import {
    Code2, Cloud, Briefcase, Smartphone, Cpu, Target, ArrowUpRight, Zap
} from 'lucide-react';
import AnimatedHeading from './AnimatedHeading';
import ScrollReveal from './ScrollReveal';

const ServicesSection = () => {
    const { t, i18n } = useTranslation();

    const getCategoryIcon = (id, className = 'w-6 h-6') => {
        switch (id) {
            case 'web': return <Code2 className={className} />;
            case 'cloud': return <Cloud className={className} />;
            case 'saas': return <Briefcase className={className} />;
            case 'mobile': return <Smartphone className={className} />;
            case 'iot': return <Cpu className={className} />;
            case 'seo': return <Target className={className} />;
            default: return <Zap className={className} />;
        }
    };

    const categories = t('services.categories', { returnObjects: true }) || [];

    return (
        <section id="services" className="bg-[#FFFEFD] text-[#080D10] border-b border-[#E5E5E5]">
            {/* Editorial Header */}
            <div className="max-w-7xl mx-auto px-6 pt-24 pb-16 lg:pt-32 lg:pb-20">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6" key={i18n.language}>
                    <div className="max-w-2xl">
                        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#080D10] mb-4 animate-text-flip">
                            <span className="text-[#FF7A00]">03 /</span>
                            <span>{t('services.title')}</span>
                        </div>
                        <AnimatedHeading
                            as="h2"
                            key={`services-h2-${i18n.language}`}
                            text={t('services.title')}
                            className="phn-display text-4xl sm:text-5xl lg:text-6xl font-bold text-[#080D10] tracking-[-0.03em] leading-[1.08]"
                        />
                    </div>
                    <p
                        className="text-base sm:text-lg text-[#525860] max-w-md leading-relaxed animate-text-flip"
                        style={{ animationDelay: '0.16s' }}
                    >
                        {t('services.subtitle')}
                    </p>
                </div>
            </div>

            {/* Alternating Light / Dark Obsidian Category Bands */}
            <div className="flex flex-col">
                {Array.isArray(categories) && categories.map((category, index) => {
                    const isDarkBand = index % 2 === 1;

                    return (
                        <div
                            key={index}
                            className={`py-16 lg:py-24 px-6 border-t transition-colors ${
                                isDarkBand
                                    ? 'bg-[#080D10] text-white border-[#1F2122]'
                                    : 'bg-[#F8F8F8] text-[#080D10] border-[#E5E5E5]'
                            }`}
                        >
                            <div className="max-w-7xl mx-auto flex flex-col gap-10">
                                {/* Category Header */}
                                <div className="flex items-center justify-between gap-4">
                                    <div className="flex items-center gap-4">
                                        <div className={`w-13 h-13 w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                                            isDarkBand
                                                ? 'bg-[#121A1F] border-[#272727] text-[#FF7A00]'
                                                : 'bg-[#080D10] border-[#080D10] text-[#FF7A00]'
                                        }`}>
                                            {getCategoryIcon(category.id, 'w-5 h-5')}
                                        </div>
                                        <div>
                                            <span className="block text-[11px] font-bold uppercase tracking-[0.16em] text-[#FF7A00] mb-1">
                                                0{index + 1} / SERVICE LINE
                                            </span>
                                            <AnimatedHeading
                                                as="h3"
                                                key={`cat-h3-${index}-${i18n.language}`}
                                                text={category.title}
                                                delayStep={0.05}
                                                className={`phn-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] ${
                                                    isDarkBand ? 'text-white' : 'text-[#080D10]'
                                                }`}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Cards Grid */}
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {Array.isArray(category.items) && category.items.map((item, i) => {
                                        const isFeaturedLight = !isDarkBand && i === 0;

                                        return (
                                            <ScrollReveal
                                                key={`${i}-${i18n.language}`}
                                                variant="up"
                                                delay={(i % 3) * 0.1}
                                                className="flex"
                                            >
                                                <div
                                                    className={`w-full relative p-8 rounded-3xl border transition-all duration-500 group flex flex-col justify-between overflow-hidden cursor-pointer ${
                                                        isDarkBand
                                                            ? 'bg-[#121A1F] border-[#272727] hover:border-[#FF7A00] hover:-translate-y-1.5 hover:shadow-[0_24px_60px_-15px_rgba(255,122,0,0.22)]'
                                                            : isFeaturedLight
                                                                ? 'bg-[#080D10] text-white border-[#080D10] hover:border-[#FF7A00] hover:-translate-y-1.5 shadow-[0_24px_50px_-15px_rgba(8,13,16,0.28)]'
                                                                : 'bg-[#FFFFFF] border-[#E5E5E5] hover:bg-[#080D10] hover:border-[#080D10] hover:-translate-y-1.5 hover:shadow-[0_24px_50px_-15px_rgba(8,13,16,0.22)]'
                                                    }`}
                                                >
                                                {/* Ambient Corner Glow */}
                                                <div className="absolute -right-14 -top-14 w-44 h-44 rounded-full bg-[#FF7A00] blur-[70px] opacity-0 group-hover:opacity-25 transition-opacity duration-500 pointer-events-none"></div>

                                                {/* Oversized Watermark Index */}
                                                <div className={`phn-display absolute right-6 bottom-12 text-7xl font-extrabold leading-none select-none pointer-events-none transition-all duration-500 ${
                                                    isDarkBand
                                                        ? 'text-white/[0.04] group-hover:text-[#FF7A00]/15'
                                                        : isFeaturedLight
                                                            ? 'text-white/[0.06] group-hover:text-[#FF7A00]/20'
                                                            : 'text-[#080D10]/[0.04] group-hover:text-[#FF7A00]/20'
                                                }`}>
                                                    {String(i + 1).padStart(2, '0')}
                                                </div>

                                                <div className="relative z-10">
                                                    {/* Top Row: Icon + Arrow */}
                                                    <div className="flex items-center justify-between mb-8">
                                                        <div className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 ${
                                                            isDarkBand
                                                                ? 'bg-[#1F2122] text-[#FF7A00] group-hover:bg-[#FF7A00] group-hover:text-white'
                                                                : isFeaturedLight
                                                                    ? 'bg-[#1F2122] text-[#FF7A00] group-hover:bg-[#FF7A00] group-hover:text-white'
                                                                    : 'bg-[#F8F8F8] border border-[#E5E5E5] text-[#080D10] group-hover:bg-[#FF7A00] group-hover:border-[#FF7A00] group-hover:text-white'
                                                        }`}>
                                                            {getCategoryIcon(category.id, 'w-5 h-5')}
                                                        </div>

                                                        <span className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all duration-300 ${
                                                            isDarkBand || isFeaturedLight
                                                                ? 'border-[#272727] text-white group-hover:bg-[#FF7A00] group-hover:border-[#FF7A00] group-hover:rotate-45'
                                                                : 'border-[#E5E5E5] text-[#080D10] group-hover:bg-[#FF7A00] group-hover:border-[#FF7A00] group-hover:text-white group-hover:rotate-45'
                                                        }`}>
                                                            <ArrowUpRight className="w-4 h-4" />
                                                        </span>
                                                    </div>

                                                    <h4 className={`phn-display text-xl sm:text-2xl font-bold mb-3 leading-snug transition-colors duration-300 ${
                                                        isDarkBand || isFeaturedLight
                                                            ? 'text-white group-hover:text-[#FF7A00]'
                                                            : 'text-[#080D10] group-hover:text-white'
                                                    }`}>
                                                        {item.title}
                                                    </h4>

                                                    <p className={`text-sm sm:text-base leading-relaxed mb-8 transition-colors duration-300 ${
                                                        isDarkBand || isFeaturedLight
                                                            ? 'text-[#A1A8B0] group-hover:text-[#D1D5DB]'
                                                            : 'text-[#525860] group-hover:text-[#A1A8B0]'
                                                    }`}>
                                                        {item.desc}
                                                    </p>
                                                </div>

                                                {/* Bottom Action Bar */}
                                                <div className="relative z-10 pt-5">
                                                    <div className={`h-px w-full mb-4 relative overflow-hidden ${
                                                        isDarkBand || isFeaturedLight ? 'bg-[#272727]' : 'bg-[#E5E5E5] group-hover:bg-[#272727]'
                                                    }`}>
                                                        <div className="absolute inset-y-0 left-0 w-0 group-hover:w-full bg-[#FF7A00] transition-all duration-500"></div>
                                                    </div>

                                                    <div className="flex items-center justify-between">
                                                        <span className={`text-xs font-bold uppercase tracking-[0.14em] transition-colors ${
                                                            isDarkBand || isFeaturedLight
                                                                ? 'text-[#FF7A00]'
                                                                : 'text-[#080D10] group-hover:text-[#FF7A00]'
                                                        }`}>
                                                            {t('services.learnMore', 'Подробнее')}
                                                        </span>
                                                        <span className={`text-xs font-bold ${
                                                            isDarkBand || isFeaturedLight
                                                                ? 'text-[#64748B]'
                                                                : 'text-[#94A3B8] group-hover:text-[#FF7A00]'
                                                        }`}>
                                                            {String(i + 1).padStart(2, '0')}
                                                        </span>
                                                    </div>
                                                </div>
                                                </div>
                                            </ScrollReveal>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

export default ServicesSection;
