import React, { useRef } from 'react';
import { IconChevronRight, IconChevronLeft } from "@tabler/icons-react";

interface HorizontalCategoryListProps {
    categories: any[];
    selectedCategory: string | number;
    onSelect: (id: string | number) => void;
}

export function HorizontalCategoryList({ categories, selectedCategory, onSelect }: HorizontalCategoryListProps) {
    const scrollRef = useRef<HTMLDivElement>(null);

    const scroll = (direction: 'left' | 'right') => {
        if (scrollRef.current) {
            scrollRef.current.scrollBy({ left: direction === 'left' ? -300 : 300, behavior: 'smooth' });
        }
    };

    return (
        <div className="relative flex items-center bg-background-primary-default px-2 py-4 border-b border-border-table">
            {/* Scroll Buttons (Large for Touch) */}
            <button
                onClick={() => scroll('left')}
                className="p-3 bg-background-secondary-default text-text-secondary hover:text-text-primary rounded-full shadow-sm hover:bg-background-tertiary-default disabled:opacity-50 shrink-0 mx-2"
            >
                <IconChevronLeft size={24} />
            </button>

            <div
                ref={scrollRef}
                className="flex gap-3 overflow-x-auto scrollbar-hide snap-x scroll-smooth px-2 w-full"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
                <button
                    onClick={() => onSelect('ALL')}
                    className={`
 snap-start shrink-0 px-6 py-3 rounded-xl font-semibold text-lg shadow-sm border-2 transition-all flex items-center gap-2
 ${selectedCategory === 'ALL'
                            ? 'bg-bloom-600 text-white border-bloom-600 scale-105 shadow-md'
                            : 'bg-background-secondary-default text-text-secondary border-transparent hover:bg-background-secondary-default hover:text-text-primary'
                        }
                    `}
                >
                    <span className="text-2xl">🍽️</span> TODOS
                </button>

                {categories.map((cat) => (
                    <button
                        key={cat.id}
                        onClick={() => onSelect(cat.id)}
                        className={`
 snap-start shrink-0 px-6 py-3 rounded-xl font-semibold text-lg shadow-sm border-2 transition-all flex items-center gap-2 whitespace-nowrap
 ${selectedCategory === cat.id
                                ? 'bg-bloom-600 text-white border-bloom-600 scale-105 shadow-md z-10'
                                : 'bg-background-secondary-default text-text-secondary border-transparent hover:bg-background-secondary-default hover:text-text-primary'
                            }
                        `}
                    >
                        <span className="text-2xl">{cat.icon}</span>
                        {cat.name}
                    </button>
                ))}
            </div>

            <button
                onClick={() => scroll('right')}
                className="p-3 bg-background-secondary-default text-text-secondary hover:text-text-primary rounded-full shadow-sm hover:bg-background-tertiary-default disabled:opacity-50 shrink-0 mx-2"
            >
                <IconChevronRight size={24} />
            </button>
        </div>
    );
}
