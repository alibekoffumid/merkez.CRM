import React from 'react';
import { useTranslation } from 'react-i18next';
import {
    Code2, Cloud, Briefcase, Smartphone, Cpu, Target, ArrowUpRight, Zap
} from 'lucide-react';
import AnimatedHeading from './AnimatedHeading';

const ServicesSection = () => {
    const { t, i18n } = useTranslation();

    const getCategoryIcon = (id) => {
        switch (id) {
            case 'web': return <Code2 className="w-6 h-6" />;
            case 'cloud': return <Cloud className="w-6 h-6" />;
            case 'saas': return <Briefcase className="w-6 h-6" />;
            case 'mobile': return <Smartphone className="w-6 h-6" />;
            case 'iot': return <Cpu className="w-6 h-6" />;
            case 'seo': return <Target className="w-6 h-6" />;
            default: return <Zap className="w-6 h-6" />;
        }
    };

    const categories = t('services.categories', { returnObjects: true }) || [];

    return (
        <section id="services" className="bg-[#F8F8F8] text-[#080D10] py-24 lg:py-32 px-6 border-b border-[#E5E5E5]">
            <div className="max-w-7xl mx-auto">
                {/* Editorial Header */}
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-16 pb-12 border-b border-[#E5E5E5]" key={i18n.language}>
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

                {/* Categories */}
                <div className="flex flex-col gap-16 lg:gap-20">
                    {Array.isArray(categories) && categories.map((category, index) => (
                        <div key={index} className="flex flex-col gap-7">
                            <div className="flex items-center justify-between gap-4">
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-xl bg-[#080D10] text-[#FF7A00] flex items-center justify-center shrink-0">
                                        {getCategoryIcon(category.id)}
                                    </div>
                                    <AnimatedHeading
                                        as="h3"
                                        key={`cat-h3-${index}-${i18n.language}`}
                                        text={category.title}
                                        delayStep={0.05}
                                        className="phn-display text-2xl sm:text-3xl font-bold text-[#080D10] tracking-[-0.02em]"
                                    />
                                </div>
                                <span className="hidden sm:inline-block text-xs font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
                                    0{index + 1}
                                </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {Array.isArray(category.items) && category.items.map((item, i) => (
                                    <div
                                        key={`${i}-${i18n.language}`}
                                        className="group bg-[#FFFFFF] p-7 rounded-2xl border border-[#E5E5E5] hover:border-[#080D10] transition-all duration-300 flex flex-col justify-between cursor-pointer animate-text-flip"
                                        style={{ animationDelay: `${(index * 3 + i) * 0.05}s` }}
                                    >
                                        <div>
                                            <div className="flex items-start justify-between gap-4 mb-4">
                                                <h4 className="phn-display text-xl font-bold text-[#080D10] group-hover:text-[#FF7A00] transition-colors leading-snug">
                                                    {item.title}
                                                </h4>
                                                <span className="w-8 h-8 rounded-full border border-[#E5E5E5] flex items-center justify-center text-[#080D10] group-hover:bg-[#FF7A00] group-hover:border-[#FF7A00] group-hover:text-white transition-all shrink-0">
                                                    <ArrowUpRight className="w-4 h-4" />
                                                </span>
                                            </div>
                                            <p className="text-sm sm:text-base text-[#525860] leading-relaxed mb-6">
                                                {item.desc}
                                            </p>
                                        </div>

                                        <div className="pt-4 border-t border-[#F0EFEF] flex items-center justify-between text-xs font-bold uppercase tracking-[0.12em] text-[#080D10] group-hover:text-[#FF7A00] transition-colors">
                                            <span>{t('services.learnMore', 'Подробнее')}</span>
                                            <span className="text-[#94A3B8] group-hover:text-[#FF7A00]">
                                                {String(i + 1).padStart(2, '0')}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
};

export default ServicesSection;
