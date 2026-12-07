import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface AccordionItemData {
  id: string;
  question: string;
  answer: string;
}

interface AccordionProps {
  items: AccordionItemData[];
  allowMultiple?: boolean;
  variant?: 'card' | 'minimal';
}

export const Accordion: React.FC<AccordionProps> = ({
  items,
  allowMultiple = false,
  variant = 'card',
}) => {
  const [openIds, setOpenIds] = useState<string[]>([]);

  const toggleItem = (id: string) => {
    if (allowMultiple) {
      setOpenIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
      );
    } else {
      setOpenIds((prev) => (prev.includes(id) ? [] : [id]));
    }
  };

  if (variant === 'minimal') {
    return (
      <div className="pub-accordion-minimal border-t border-[#E6E7EB] space-y-3 pt-1">
        {items.map((item) => {
          const isOpen = openIds.includes(item.id);
          return (
            <div
              key={item.id}
              className="pub-accordion-minimal-row pub-card--static rounded-2xl overflow-hidden"
            >
              <button
                type="button"
                onClick={() => toggleItem(item.id)}
                aria-expanded={isOpen}
                aria-controls={`accordion-desc-${item.id}`}
                id={`accordion-btn-${item.id}`}
                className="pub-accordion-minimal-btn w-full flex items-center justify-between gap-4 py-4 px-5 text-left font-medium text-[#000000] hover:bg-[#FAFAFB] transition-colors min-h-[54px]"
              >
                <span className="text-base sm:text-[17px] leading-snug">{item.question}</span>
                <span
                  aria-hidden="true"
                  className={`w-7 h-7 rounded-full grid place-items-center text-base leading-none font-bold shrink-0 transition-all duration-200 ${
                    isOpen
                      ? 'rotate-45 bg-[var(--pub-primary,#047857)] text-[var(--pub-primary-ink,#FFFFFF)]'
                      : 'bg-[var(--pub-lime-soft,#ECFDF5)] text-[var(--pub-primary,#047857)] border border-[var(--pub-line,#A7F3D0)]'
                  }`}
                >
                  +
                </span>
              </button>
              {isOpen && (
                <div
                  id={`accordion-desc-${item.id}`}
                  role="region"
                  aria-labelledby={`accordion-btn-${item.id}`}
                  className="pub-accordion-body px-5 pb-5 pr-8 text-[15px] sm:text-base text-[#1F2937] leading-relaxed"
                >
                  {item.answer}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const isOpen = openIds.includes(item.id);

        return (
          <div
            key={item.id}
            className="pub-accordion-card border border-brand-subtle rounded-2xl bg-white overflow-hidden transition-all shadow-xs"
          >
            <button
              type="button"
              onClick={() => toggleItem(item.id)}
              aria-expanded={isOpen}
              aria-controls={`accordion-desc-${item.id}`}
              id={`accordion-btn-${item.id}`}
              className="pub-accordion-card-btn w-full flex items-center justify-between p-5 text-left font-semibold text-brand-ink hover:text-brand-primary transition-colors min-h-[52px]"
            >
              <span className="text-base sm:text-lg font-heading pr-4">
                {item.question}
              </span>
              <ChevronDown
                className={`w-5 h-5 text-[var(--pub-muted,#9CA3AF)] shrink-0 transition-transform duration-200 ${
                  isOpen ? 'rotate-180 text-[var(--pub-primary,#059669)]' : ''
                }`}
              />
            </button>

            {isOpen && (
              <div
                id={`accordion-desc-${item.id}`}
                role="region"
                aria-labelledby={`accordion-btn-${item.id}`}
                className="pub-accordion-body px-5 pb-5 text-[15px] sm:text-base text-gray-700 leading-relaxed border-t border-gray-100 pt-3.5"
              >
                {item.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
