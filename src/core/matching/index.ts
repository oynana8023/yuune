/**
 * 匹配规则统一出口：业务代码一律从 '../matching' 引入，
 * 不直接引用 rules.ts / gate.ts / title.ts，便于审计「所有规则只在一处」。
 */
export * from './rules';
export * from './gate';
export * from './title';
