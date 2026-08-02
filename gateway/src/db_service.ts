import fs from 'fs';
import path from 'path';

export interface Product {
  product_id: string;
  name: string;
  summary: string;
  category: string;
  key_features: string[];
  target: string[];
  restrictions: string[];
  media_url?: string;
}

export interface FAQ {
  id: string;
  question: string;
  answer: string;
}

export class DBService {
  private products: Product[] = [];
  private faqs: FAQ[] = [];

  constructor() {
    this.loadData();
  }

  private loadData() {
    const productsPath = path.join(__dirname, '../data/products.json');
    const faqPath = path.join(__dirname, '../data/faq.json');

    if (fs.existsSync(productsPath)) {
      this.products = JSON.parse(fs.readFileSync(productsPath, 'utf-8'));
    }
    if (fs.existsSync(faqPath)) {
      this.faqs = JSON.parse(fs.readFileSync(faqPath, 'utf-8'));
    }
    console.log(`[DBService] Loaded ${this.products.length} products and ${this.faqs.length} FAQs into zero-dependency search engine.`);
  }

  public searchProduct(query: string): { facts: string[]; media_url?: string; product_id?: string; confidence: number } {
    const cleanQuery = query.trim().toLowerCase();
    
    // 1. Direct product name or ID exact match
    const matchedProduct = this.products.find(
      (p) =>
        p.product_id.toLowerCase().includes(cleanQuery) ||
        p.name.toLowerCase().includes(cleanQuery) ||
        cleanQuery.includes(p.name.toLowerCase())
    );

    if (matchedProduct) {
      return {
        product_id: matchedProduct.product_id,
        facts: [
          `商品名: ${matchedProduct.name}`,
          `概要: ${matchedProduct.summary}`,
          `主な機能: ${matchedProduct.key_features.join('、')}`,
          `対象顧客: ${matchedProduct.target.join('、')}`
        ],
        media_url: matchedProduct.media_url,
        confidence: 0.98
      };
    }

    // 2. Keyword & Feature relevance scoring search
    let bestProduct: Product | null = null;
    let maxScore = 0;

    for (const p of this.products) {
      let score = 0;
      const textToSearch = `${p.name} ${p.summary} ${p.category} ${p.key_features.join(' ')} ${p.target.join(' ')}`.toLowerCase();
      
      const keywords = cleanQuery.split(/[\s,、。]+/);
      for (const kw of keywords) {
        if (kw.length > 1 && textToSearch.includes(kw)) {
          score += 10;
        }
      }

      if (score > maxScore) {
        maxScore = score;
        bestProduct = p;
      }
    }

    if (bestProduct && maxScore >= 10) {
      return {
        product_id: bestProduct.product_id,
        facts: [
          `商品名: ${bestProduct.name}`,
          `概要: ${bestProduct.summary}`,
          `主な特徴: ${bestProduct.key_features.slice(0, 3).join('、')}`
        ],
        media_url: bestProduct.media_url,
        confidence: 0.85
      };
    }

    // 3. FAQ Match
    const matchedFaq = this.faqs.find((f) => 
      f.question.includes(cleanQuery) || 
      cleanQuery.includes(f.question.substring(0, 6)) || 
      cleanQuery.includes('概要') || 
      cleanQuery.includes('会社')
    );

    if (matchedFaq) {
      return {
        facts: [matchedFaq.answer],
        confidence: 0.9
      };
    }

    return {
      facts: ['該当する製品仕様データがローカルDBに見つかりませんでした。ブース担当スタッフを案内いたします。'],
      confidence: 0.4
    };
  }

  public getAllProducts(): Product[] {
    return this.products;
  }

  public getAllFAQs(): FAQ[] {
    return this.faqs;
  }
}
