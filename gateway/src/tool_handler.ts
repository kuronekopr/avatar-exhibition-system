import { DBService } from './db_service';

export class ToolHandler {
  private dbService: DBService;

  constructor(dbService: DBService) {
    this.dbService = dbService;
  }

  public getToolDefinitions() {
    return [
      {
        type: 'function',
        name: 'search_product',
        description: '商品仕様、機能、製品概要をローカル商品DBから高速検索する',
        parameters: {
          type: 'object',
          properties: {
            question: {
              type: 'string',
              description: '検索したい商品名やキーワード、または質問内容'
            },
            product_id: {
              type: 'string',
              description: '特定のプロダクトID（わかれば）'
            }
          },
          required: ['question']
        }
      },
      {
        type: 'function',
        name: 'show_product_media',
        description: '大型モニター画面に特定商品の画像やスライド・デモ動画を表示する',
        parameters: {
          type: 'object',
          properties: {
            product_id: {
              type: 'string',
              description: '表示対象のプロダクトID (例: PRODUCT-AI-VISION)'
            }
          },
          required: ['product_id']
        }
      },
      {
        type: 'function',
        name: 'request_human_staff',
        description: '詳しい見積もりや技術対話のためにブース内の人間スタッフの案内・呼び出しを行う',
        parameters: {
          type: 'object',
          properties: {
            reason: {
              type: 'string',
              description: 'スタッフの対応が必要な理由や質問内容'
            }
          },
          required: ['reason']
        }
      }
    ];
  }

  public async executeTool(name: string, args: any): Promise<{ result: any; ui_event?: any }> {
    console.log(`Executing Tool Call: ${name}`, args);

    if (name === 'search_product') {
      const searchResult = this.dbService.searchProduct(args.question || args.product_id || '');
      let uiEvent = null;
      if (searchResult.media_url && searchResult.product_id) {
        uiEvent = {
          type: 'SHOW_MEDIA',
          productId: searchResult.product_id,
          mediaUrl: searchResult.media_url
        };
      }
      return {
        result: {
          facts: searchResult.facts,
          confidence: searchResult.confidence
        },
        ui_event: uiEvent
      };
    }

    if (name === 'show_product_media') {
      const products = this.dbService.getAllProducts();
      const p = products.find((item) => item.product_id === args.product_id);
      return {
        result: {
          status: p ? 'displayed' : 'not_found',
          product_name: p ? p.name : args.product_id
        },
        ui_event: {
          type: 'SHOW_MEDIA',
          productId: args.product_id,
          mediaUrl: p?.media_url || ''
        }
      };
    }

    if (name === 'request_human_staff') {
      return {
        result: {
          status: 'staff_notified',
          message: '担当ブーススタッフに通知しました。すぐにお伺いいたします。'
        },
        ui_event: {
          type: 'NOTIFY_STAFF',
          reason: args.reason
        }
      };
    }

    return {
      result: { error: `Unknown tool name: ${name}` }
    };
  }
}
