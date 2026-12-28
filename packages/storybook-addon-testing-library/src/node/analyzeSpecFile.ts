import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

import type { NamePart, StoryReference } from '../shared/types.ts';
import { scriptKind } from './mockPlugin.ts';

export type AnalyzedTest = {
  name: NamePart[];
  line: number;
  isTemplate: boolean;
  storyReferences: StoryReference[];
};

export type SpecAnalysis = {
  tests: AnalyzedTest[];
  /** Absolute paths to the stories files the spec file imports */
  storiesFiles: string[];
};

const TEST_FUNCTIONS = new Set(['it', 'test']);
const DESCRIBE_FUNCTIONS = new Set(['describe', 'suite']);
const HOOKS = new Set(['beforeEach', 'beforeAll', 'afterEach', 'afterAll']);
const TEMPLATE_MODIFIERS = new Set(['each', 'for']);
const EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js'];

const escapeRegex = (text: string) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/** Turns an .each name such as 'formats %s as $expected' into a regex pattern */
const templateToPattern = (text: string) => {
  let pattern = '';
  let last = 0;
  for (const match of text.matchAll(/%[sdifjoOc#$%]|\$[A-Za-z_$][\w$]*(?:\.[\w$]+)*/g)) {
    pattern += escapeRegex(text.slice(last, match.index));
    pattern += match[0] === '%%' ? '%' : '.*?';
    last = match.index + match[0].length;
  }
  return pattern + escapeRegex(text.slice(last));
};

const toNamePart = (node: ts.Expression | undefined, source: ts.SourceFile, isTemplate: boolean): NamePart => {
  if (!node) {
    return { text: '', pattern: '' };
  }
  const toPattern = (text: string) => (isTemplate ? templateToPattern(text) : escapeRegex(text));
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return { text: node.text, pattern: toPattern(node.text) };
  }
  if (ts.isTemplateExpression(node)) {
    const parts = [node.head.text, ...node.templateSpans.map(span => span.literal.text)];
    return {
      text: node.getText(source).slice(1, -1),
      pattern: parts.map(toPattern).join('.*?'),
    };
  }
  return { text: node.getText(source), pattern: null };
};

const findStoriesFile = (specFile: string, specifier: string) => {
  if (!specifier.startsWith('.') || !/\.stories(\.[jt]sx?)?$/.test(specifier)) {
    return undefined;
  }
  const base = path.resolve(path.dirname(specFile), specifier);
  // './X.stories.js' is how an import of X.stories.tsx is written with explicit extensions
  const withoutJsExtension = base.replace(/\.[cm]?jsx?$/, '');
  const candidates = [
    base,
    ...EXTENSIONS.map(extension => base + extension),
    ...(withoutJsExtension === base ? [] : ['.tsx', '.ts'].map(extension => withoutJsExtension + extension)),
  ];
  return candidates.find(file => fs.existsSync(file) && fs.statSync(file).isFile());
};

type Call = {
  type: 'test' | 'describe' | 'hook';
  isTemplate: boolean;
  argument: readonly ts.Expression[];
};

/**
 * Recognizes it('name', fn), it.skip(...), it.each(table)('name', fn), describe.each(...)(...) and so on.
 */
const classifyCall = (call: ts.CallExpression): Call | undefined => {
  let expression: ts.Expression = call.expression;
  let isTemplate = false;
  if (ts.isCallExpression(expression) || ts.isTaggedTemplateExpression(expression)) {
    const inner = ts.isCallExpression(expression) ? expression.expression : expression.tag;
    if (!ts.isPropertyAccessExpression(inner) || !TEMPLATE_MODIFIERS.has(inner.name.text)) {
      return undefined;
    }
    isTemplate = true;
    expression = inner.expression;
  }
  const modifiers: string[] = [];
  while (ts.isPropertyAccessExpression(expression)) {
    modifiers.push(expression.name.text);
    expression = expression.expression;
  }
  if (!ts.isIdentifier(expression) || modifiers.some(modifier => TEMPLATE_MODIFIERS.has(modifier))) {
    return undefined;
  }
  const name = expression.text;
  const type = TEST_FUNCTIONS.has(name)
    ? 'test'
    : DESCRIBE_FUNCTIONS.has(name)
      ? 'describe'
      : HOOKS.has(name)
        ? 'hook'
        : undefined;
  return type ? { type, isTemplate, argument: call.arguments } : undefined;
};

const findFunctionArgument = (argument: readonly ts.Expression[]) =>
  argument.find(arg => ts.isArrowFunction(arg) || ts.isFunctionExpression(arg));

const addUnique = (list: StoryReference[], added: Iterable<StoryReference>) => {
  for (const created of added) {
    if (!list.some(ref => ref.storiesFile === created.storiesFile && ref.exportName === created.exportName)) {
      list.push(created);
    }
  }
  return list;
};

export const analyzeSpecFile = (specFile: string, sourceText = fs.readFileSync(specFile, 'utf-8')): SpecAnalysis => {
  // By the file's extension: in a .ts file <T>(x: T) => x is a generic function, and not JSX
  const source = ts.createSourceFile(specFile, sourceText, ts.ScriptTarget.Latest, true, scriptKind(specFile));

  /** import * as stories from './X.stories' */
  const storiesNamespaces = new Map<string, string>();
  /** import { Default } from './X.stories': a CSF Next story is used as it is, without composeStories */
  const namedStoriesImports = new Map<string, StoryReference>();
  const storiesFiles = new Set<string>();
  /** const { Default } = composeStories(stories) */
  const composedStories = new Map<ts.Node, StoryReference>();
  /** const alle = composeStories(stories) */
  const composedCollections = new Map<ts.Node, string>();
  /** Top level functions and variables, so helpers that use stories can be followed */
  const topLevelDeclarations = new Map<string, ts.Node>();

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      // A type import does not use the stories
      const storiesFile = statement.importClause?.isTypeOnly
        ? undefined
        : findStoriesFile(specFile, statement.moduleSpecifier.text);
      const clause = statement.importClause;
      const bindings = clause?.namedBindings;
      const importsValue =
        !!clause?.name ||
        (!!bindings && (ts.isNamespaceImport(bindings) || bindings.elements.some(element => !element.isTypeOnly)));
      if (storiesFile && importsValue) {
        storiesFiles.add(storiesFile);
      }
      if (storiesFile && bindings && ts.isNamespaceImport(bindings)) {
        storiesNamespaces.set(bindings.name.text, storiesFile);
      } else if (storiesFile && bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements.filter(element => !element.isTypeOnly)) {
          const exportName = (element.propertyName ?? element.name).text;
          namedStoriesImports.set(element.name.text, { storiesFile, exportName });
        }
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      topLevelDeclarations.set(statement.name.text, statement);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.initializer) {
          topLevelDeclarations.set(declaration.name.text, declaration.initializer);
        }
      }
    }
  }

  const storyReferenceFromExpression = (expression: ts.Expression | undefined): StoryReference | undefined => {
    if (!expression) {
      return undefined;
    }
    if (ts.isIdentifier(expression)) {
      return namedStoriesImports.get(expression.text);
    }
    if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression)) {
      const storiesFile = storiesNamespaces.get(expression.expression.text);
      return storiesFile ? { storiesFile, exportName: expression.name.text } : undefined;
    }
    return undefined;
  };

  const findComposeCalls = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const fn = node.expression.text;
      const parent = node.parent;
      if (fn === 'composeStories' && node.arguments[0] && ts.isIdentifier(node.arguments[0])) {
        const storiesFile = storiesNamespaces.get(node.arguments[0].text);
        if (storiesFile && ts.isVariableDeclaration(parent)) {
          if (ts.isObjectBindingPattern(parent.name)) {
            for (const element of parent.name.elements) {
              if (ts.isIdentifier(element.name)) {
                const exportName = element.propertyName?.getText(source) ?? element.name.text;
                composedStories.set(element, { storiesFile, exportName });
              }
            }
          } else if (ts.isIdentifier(parent.name)) {
            composedCollections.set(parent, storiesFile);
          }
        }
      } else if (fn === 'composeStory' && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
        const reference = storyReferenceFromExpression(node.arguments[0]);
        if (reference) {
          composedStories.set(parent, reference);
        }
      }
    }
    ts.forEachChild(node, findComposeCalls);
  };
  findComposeCalls(source);

  const bindingsOf = (name: ts.BindingName, declaration: ts.Node, found: Map<string, ts.Node>) => {
    if (ts.isIdentifier(name)) {
      found.set(name.text, declaration);
    } else {
      for (const element of name.elements) {
        if (!ts.isOmittedExpression(element)) {
          bindingsOf(element.name, element, found);
        }
      }
    }
  };

  const scopeCache = new Map<ts.Node, Map<string, ts.Node>>();

  /** What a block, a function or a loop declares itself, by name. Not what the blocks and functions inside it do. */
  const declarationsIn = (scope: ts.Node) => {
    let found = scopeCache.get(scope);
    if (found) {
      return found;
    }
    found = new Map<string, ts.Node>();
    const declarationList = (list: ts.Node | undefined) => {
      if (list && ts.isVariableDeclarationList(list)) {
        list.declarations.forEach(declaration => bindingsOf(declaration.name, declaration, found));
      }
    };
    if (ts.isFunctionLike(scope)) {
      scope.parameters.forEach(parameter => bindingsOf(parameter.name, parameter, found));
    } else if (ts.isBlock(scope) || ts.isCaseClause(scope) || ts.isDefaultClause(scope)) {
      for (const statement of scope.statements) {
        if (ts.isVariableStatement(statement)) {
          declarationList(statement.declarationList);
        } else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name) {
          found.set(statement.name.text, statement);
        }
      }
    } else if (ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope)) {
      declarationList(scope.initializer);
    } else if (ts.isCatchClause(scope) && scope.variableDeclaration) {
      bindingsOf(scope.variableDeclaration.name, scope.variableDeclaration, found);
    }
    scopeCache.set(scope, found);
    return found;
  };

  /**
   * What a name stands for where it is used, when a block or function around it declares it: a parameter, or a
   * variable in a describe. Undefined for the names of the file itself: the imports and the top-level declarations.
   */
  const findLocalDeclaration = (use: ts.Identifier) => {
    for (let scope = use.parent; scope && !ts.isSourceFile(scope); scope = scope.parent) {
      const declaration = declarationsIn(scope).get(use.text);
      if (declaration) {
        return declaration;
      }
    }
    return undefined;
  };

  /** The variables of the file itself, by name */
  const topLevelBindings = new Map<string, ts.Node>();
  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement)) {
      statement.declarationList.declarations.forEach(d => bindingsOf(d.name, d, topLevelBindings));
    }
  }

  /** What to read to see which stories a local name stands for: const Base = NearMax, or a local helper function */
  const followedPart = (declaration: ts.Node) =>
    ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name)
      ? declaration.initializer
      : ts.isFunctionDeclaration(declaration)
        ? declaration
        : undefined;

  /** `Default` as the key in { Default: other }, in other.Default, or as the name of something declared, is not a use */
  const isName = (node: ts.Identifier) => {
    const parent = node.parent as ts.Node & { name?: ts.Node; propertyName?: ts.Node };
    return (parent.name === node || parent.propertyName === node) && !ts.isShorthandPropertyAssignment(parent);
  };

  const referenceCache = new Map<ts.Node, StoryReference[]>();

  /**
   * `inProgress` holds the declarations on the current path, so recursive helpers do not loop forever.
   * A result that skipped one of them is missing its references, so it is not cached.
   */
  const collectStoryReferences = (
    root: ts.Node,
    inProgress: Set<ts.Node>,
  ): { references: StoryReference[]; complete: boolean } => {
    const cache = referenceCache.get(root);
    if (cache) {
      return { references: cache, complete: true };
    }
    inProgress.add(root);
    let complete = true;
    const references: StoryReference[] = [];
    const follow = (declaration: ts.Node) => {
      if (inProgress.has(declaration)) {
        complete = false;
      } else {
        const nested = collectStoryReferences(declaration, inProgress);
        addUnique(references, nested.references);
        complete &&= nested.complete;
      }
    };
    const visit = (node: ts.Node) => {
      // typeof Default in a type does not use the story
      if (ts.isTypeNode(node)) {
        return;
      }
      if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
        const local = findLocalDeclaration(node.expression);
        const variable = local ?? topLevelBindings.get(node.expression.text);
        const collection = variable && composedCollections.get(variable);
        const namespace = local ? undefined : storiesNamespaces.get(node.expression.text);
        const storiesFile = collection ?? namespace;
        if (storiesFile && node.name.text !== 'default') {
          addUnique(references, [{ storiesFile, exportName: node.name.text }]);
        }
      } else if (ts.isIdentifier(node) && !isName(node)) {
        // Default.run() and <Default.Component /> on a story imported by name, or a story composed from one.
        // A name that a block or function around the use declares is that, and not the import or the helper, and
        // the stories made with composeStories belong to the variable they were assigned to, not to its name.
        const local = findLocalDeclaration(node);
        const variable = local ?? topLevelBindings.get(node.text);
        const composed = variable && composedStories.get(variable);
        const story = composed ?? (local ? undefined : namedStoriesImports.get(node.text));
        if (story) {
          addUnique(references, [story]);
        }
        const declaration = local ? followedPart(local) : topLevelDeclarations.get(node.text);
        if (declaration) {
          follow(declaration);
        }
      }
      ts.forEachChild(node, visit);
    };
    // The root too: const Base = Default has the story as its whole initializer
    visit(root);
    inProgress.delete(root);
    if (complete) {
      referenceCache.set(root, references);
    }
    return { references, complete };
  };

  const findStoryReferences = (root: ts.Node) => collectStoryReferences(root, new Set()).references;

  const tests: AnalyzedTest[] = [];

  const visitContainer = (container: ts.Node, name: NamePart[], inherited: StoryReference[]) => {
    const statements = ts.isSourceFile(container) || ts.isBlock(container) ? container.statements : [];
    const hookReferences = [...inherited];
    for (const statement of statements) {
      if (ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)) {
        const call = classifyCall(statement.expression);
        if (call?.type === 'hook') {
          addUnique(hookReferences, findStoryReferences(statement.expression));
        }
      }
    }

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const call = classifyCall(node);
        if (call?.type === 'describe') {
          const fn = findFunctionArgument(call.argument);
          const describeName = [...name, toNamePart(call.argument[0], source, call.isTemplate)];
          if (fn && ts.isBlock(fn.body)) {
            visitContainer(fn.body, describeName, hookReferences);
          } else if (fn) {
            visit(fn.body);
          }
          return;
        }
        if (call?.type === 'test') {
          // it('name', runDefault) is followed to the function, like a call of it inside the test
          // Any of them can be the function: it('name', options, runDefault), it('name', Default.run)
          const fn = findFunctionArgument(call.argument);
          const roots = fn
            ? [fn]
            : call.argument.slice(1).filter(arg => ts.isIdentifier(arg) || ts.isPropertyAccessExpression(arg));
          const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
          tests.push({
            name: [...name, toNamePart(call.argument[0], source, call.isTemplate)],
            line: line + 1,
            isTemplate: call.isTemplate,
            storyReferences: addUnique([...hookReferences], roots.flatMap(findStoryReferences)),
          });
          return;
        }
        if (call?.type === 'hook') {
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    ts.forEachChild(container, visit);
  };

  visitContainer(source, [], []);

  return { tests, storiesFiles: [...storiesFiles] };
};
