import React, { useEffect, useRef, useState } from 'react';

const AnimatedHeading = ({
    as: Tag = 'h2',
    text = '',
    highlight = '',
    highlightClassName = 'text-[#FF7A00]',
    className = '',
    delayStep = 0.06,
    immediate = false
}) => {
    const ref = useRef(null);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        if (immediate) {
            const raf = requestAnimationFrame(() => setVisible(true));
            return () => cancelAnimationFrame(raf);
        }

        const el = ref.current;
        if (!el) return;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setVisible(true);
                    observer.unobserve(el);
                }
            },
            { threshold: 0.15, rootMargin: '0px 0px -40px 0px' }
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [immediate, text, highlight]);

    const mainWords = String(text || '').trim().split(/\s+/).filter(Boolean);
    const highlightWords = String(highlight || '').trim().split(/\s+/).filter(Boolean);

    const renderWords = (words, startIndex = 0, extraClass = '') =>
        words.map((word, i) => (
            <React.Fragment key={`${word}-${startIndex + i}`}>
                <span className="phn-word">
                    <span
                        className={extraClass}
                        style={{ transitionDelay: `${(startIndex + i) * delayStep}s` }}
                    >
                        {word}
                    </span>
                </span>
                {i < words.length - 1 ? ' ' : ''}
            </React.Fragment>
        ));

    return (
        <Tag
            ref={ref}
            className={`phn-reveal ${visible ? 'visible' : ''} ${className}`}
        >
            {renderWords(mainWords, 0)}
            {highlightWords.length > 0 && (
                <>
                    <br />
                    {renderWords(highlightWords, mainWords.length, highlightClassName)}
                </>
            )}
        </Tag>
    );
};

export default AnimatedHeading;
