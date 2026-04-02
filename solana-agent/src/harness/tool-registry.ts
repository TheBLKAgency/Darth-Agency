import { logger } from '../monitoring/logger';

export interface ToolDefinition<TInput = any, TOutput = any> {
  name: string;
  description: string;
  execute: (input: TInput) => Promise<TOutput>;
}

class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();

  register<TInput, TOutput>(tool: ToolDefinition<TInput, TOutput>): void {
    if (this.tools.has(tool.name)) {
      logger.warn({ tool: tool.name }, 'Tool already registered, overwriting');
    }
    this.tools.set(tool.name, tool);
    logger.debug({ tool: tool.name }, 'Tool registered');
  }

  get<TInput = any, TOutput = any>(name: string): ToolDefinition<TInput, TOutput> | undefined {
    return this.tools.get(name) as ToolDefinition<TInput, TOutput> | undefined;
  }

  async execute<TOutput = any>(name: string, input: any): Promise<TOutput> {
    const tool = this.tools.get(name);
    if (!tool) throw new Error(`Tool not found: ${name}`);
    logger.debug({ tool: name, input }, 'Executing tool');
    const result = await tool.execute(input);
    logger.debug({ tool: name }, 'Tool execution complete');
    return result as TOutput;
  }

  list(): string[] {
    return Array.from(this.tools.keys());
  }

  getAll(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  toManifest(): Array<{ name: string; description: string }> {
    return this.getAll().map(t => ({ name: t.name, description: t.description }));
  }
}

export const toolRegistry = new ToolRegistry();
