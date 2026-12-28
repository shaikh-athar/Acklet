import { Injectable } from '@angular/core';

export type OperationCategory = 'transform' | 'analysis' | 'convert' | 'view';

export interface OperationDefinition {
  id: string;
  label: string;
  icon: string;
  category: OperationCategory;
  tooltip: string;
  isPrimary?: boolean;
  requiresValidPayload?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class FormatOperationsService {
  private readonly jsonOperations: OperationDefinition[] = [
    {
      id: 'format',
      label: 'datalens.dataLensToolbar.format',
      icon: 'sparkles',
      category: 'transform',
      tooltip: 'datalens.formatOperations.formatBeautifyJsonCtrlEnter',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'minify',
      label: 'datalens.dataLens.minify',
      icon: 'minimize-2',
      category: 'transform',
      tooltip: 'datalens.dataLens.minifyPayloadRemoveWhitespace',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'sortKeys',
      label: 'datalens.dataLens.sortKeys',
      icon: 'arrow-up-down',
      category: 'transform',
      tooltip: 'datalens.dataLens.sortObjectKeysAlphabetically',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'stringify',
      label: 'datalens.formatOperations.stringify',
      icon: 'quote',
      category: 'transform',
      tooltip: 'datalens.formatOperations.convertJsonObjectToEscapedString',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'escape',
      label: 'datalens.formatOperations.escape',
      icon: 'arrow-right-from-line',
      category: 'transform',
      tooltip: 'datalens.formatOperations.escapeUnescapeJsonStringValue',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'flatten',
      label: 'datalens.formatOperations.flatten',
      icon: 'layers',
      category: 'transform',
      tooltip: 'datalens.formatOperations.flattenNestedObjectKeysIntoDot',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'unflatten',
      label: 'datalens.formatOperations.unflatten',
      icon: 'layout-grid',
      category: 'transform',
      tooltip: 'datalens.formatOperations.unflattenDotNotationKeysIntoNested',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'removeNulls',
      label: 'datalens.formatOperations.removeNulls',
      icon: 'filter-x',
      category: 'transform',
      tooltip: 'datalens.formatOperations.stripAllNullPropertiesRecursively',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'stripComments',
      label: 'datalens.formatOperations.removeComments',
      icon: 'file-text',
      category: 'transform',
      tooltip: 'datalens.formatOperations.stripAllAndCommentsFromJson',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'removeEmpties',
      label: 'datalens.formatOperations.removeEmpties',
      icon: 'trash-2',
      category: 'transform',
      tooltip: 'datalens.formatOperations.stripEmptyStringsObjectsAndArrays',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'toCamelCase',
      label: 'datalens.formatOperations.toCamelcase',
      icon: 'case-lower',
      category: 'transform',
      tooltip: 'datalens.formatOperations.convertAllKeyNamesToCamelcase',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'toSnakeCase',
      label: 'datalens.formatOperations.toSnakeCase',
      icon: 'variable',
      category: 'transform',
      tooltip: 'datalens.formatOperations.convertAllKeyNamesToSnake',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'toKebabCase',
      label: 'datalens.formatOperations.toKebabCase',
      icon: 'minus',
      category: 'transform',
      tooltip: 'datalens.formatOperations.convertAllKeyNamesToKebab',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'toPascalCase',
      label: 'datalens.formatOperations.toPascalcase',
      icon: 'case-upper',
      category: 'transform',
      tooltip: 'datalens.formatOperations.convertAllKeyNamesToPascalcase',
      isPrimary: false,
      requiresValidPayload: true
    }
  ];

  private readonly yamlOperations: OperationDefinition[] = [
    {
      id: 'format',
      label: 'datalens.dataLensToolbar.format',
      icon: 'sparkles',
      category: 'transform',
      tooltip: 'datalens.formatOperations.formatBeautifyYaml',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'sortKeys',
      label: 'datalens.dataLens.sortKeys',
      icon: 'arrow-up-down',
      category: 'transform',
      tooltip: 'datalens.formatOperations.sortYamlKeysAlphabetically',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'expandAnchors',
      label: 'datalens.formatOperations.expandAnchorsAliases',
      icon: 'git-fork',
      category: 'transform',
      tooltip: 'datalens.formatOperations.resolveExpandYamlAnchorsAndAliases',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'stripComments',
      label: 'datalens.formatOperations.removeComments',
      icon: 'file-text',
      category: 'transform',
      tooltip: 'datalens.formatOperations.stripAllCommentLinesFromYaml',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'tabsToSpaces',
      label: 'datalens.formatOperations.convertTabsToSpaces',
      icon: 'align-left',
      category: 'transform',
      tooltip: 'datalens.formatOperations.replaceInvalidTabsWith2Spaces',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'normalizeBooleans',
      label: 'datalens.formatOperations.normalizeBooleansNulls',
      icon: 'check',
      category: 'transform',
      tooltip: 'datalens.formatOperations.normalizeYesNoOnOffTrue',
      isPrimary: false,
      requiresValidPayload: true
    }
  ];

  private readonly xmlOperations: OperationDefinition[] = [
    {
      id: 'format',
      label: 'datalens.dataLensToolbar.format',
      icon: 'sparkles',
      category: 'transform',
      tooltip: 'datalens.formatOperations.formatPrettyPrintXmlDocument',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'minify',
      label: 'datalens.dataLens.minify',
      icon: 'minimize-2',
      category: 'transform',
      tooltip: 'datalens.formatOperations.minifyXmlRemoveWhitespace',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'stripComments',
      label: 'datalens.formatOperations.removeComments',
      icon: 'file-text',
      category: 'transform',
      tooltip: 'datalens.formatOperations.stripAllCommentBlocksFromXml',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'removePI',
      label: 'datalens.formatOperations.removeProcessingInstructions',
      icon: 'code',
      category: 'transform',
      tooltip: 'datalens.formatOperations.stripXmlStylesheetProcessingInstructions',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'sortAttributes',
      label: 'datalens.formatOperations.sortAttributes',
      icon: 'arrow-up-down',
      category: 'transform',
      tooltip: 'datalens.formatOperations.sortXmlTagAttributesAlphabetically',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'normalizeQuotes',
      label: 'datalens.formatOperations.normalizeAttributeQuotes',
      icon: 'quote',
      category: 'transform',
      tooltip: 'datalens.formatOperations.convertSingleQuotedAttributesToStandard',
      isPrimary: false,
      requiresValidPayload: true
    }
  ];

  private readonly tomlOperations: OperationDefinition[] = [
    {
      id: 'format',
      label: 'datalens.dataLensToolbar.format',
      icon: 'sparkles',
      category: 'transform',
      tooltip: 'datalens.formatOperations.formatPrettyPrintTomlDocument',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'sortKeys',
      label: 'datalens.dataLens.sortKeys',
      icon: 'arrow-up-down',
      category: 'transform',
      tooltip: 'datalens.formatOperations.alphabeticallySortKeysInsideTomlSections',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'normalizeTables',
      label: 'datalens.formatOperations.normalizeTablesSections',
      icon: 'layout',
      category: 'transform',
      tooltip: 'datalens.formatOperations.cleanSpacingAroundTableSectionHeaders',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'normalizeInlineTables',
      label: 'datalens.formatOperations.normalizeInlineTablesArrays',
      icon: 'brackets',
      category: 'transform',
      tooltip: 'datalens.formatOperations.cleanInlineTableA1And',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'removeEmpties',
      label: 'datalens.formatOperations.removeEmptyValues',
      icon: 'trash-2',
      category: 'transform',
      tooltip: 'datalens.formatOperations.stripEmptyKeysAndEmptyTable',
      isPrimary: false,
      requiresValidPayload: true
    }
  ];

  private readonly csvOperations: OperationDefinition[] = [
    {
      id: 'format',
      label: 'datalens.formatOperations.formatNormalize',
      icon: 'sparkles',
      category: 'transform',
      tooltip: 'datalens.formatOperations.normalizeCsvDelimitersColumnAlignment',
      isPrimary: true,
      requiresValidPayload: true
    },
    {
      id: 'trimWhitespace',
      label: 'datalens.formatOperations.trimCellWhitespace',
      icon: 'align-center',
      category: 'transform',
      tooltip: 'datalens.formatOperations.trimLeadingTrailingWhitespaceFromAll',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'removeEmptyRows',
      label: 'datalens.formatOperations.removeEmptyRows',
      icon: 'trash-2',
      category: 'transform',
      tooltip: 'datalens.formatOperations.stripCompletelyEmptyCsvRows',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'removeDuplicateRows',
      label: 'datalens.formatOperations.removeDuplicateRows',
      icon: 'copy-x',
      category: 'transform',
      tooltip: 'datalens.formatOperations.deduplicateIdenticalCsvDataRows',
      isPrimary: false,
      requiresValidPayload: true
    },
    {
      id: 'normalizeQuotes',
      label: 'datalens.formatOperations.normalizeQuotes',
      icon: 'quote',
      category: 'transform',
      tooltip: 'datalens.formatOperations.standardizeCsvQuoteEscaping',
      isPrimary: false,
      requiresValidPayload: true
    }
  ];

  private readonly curlOperations: OperationDefinition[] = [
    {
      id: 'extractBody',
      label: 'datalens.formatOperations.extractRequestBodyJson',
      icon: 'file-json',
      category: 'transform',
      tooltip: 'datalens.formatOperations.extractHttpPostPutPayloadFrom',
      isPrimary: true,
      requiresValidPayload: false
    },
    {
      id: 'extractHeaders',
      label: 'datalens.formatOperations.extractHeadersJson',
      icon: 'list',
      category: 'transform',
      tooltip: 'datalens.formatOperations.extractHttpHeadersAsJsonObject',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'extractUrl',
      label: 'datalens.formatOperations.extractUrlQueryParams',
      icon: 'link',
      category: 'transform',
      tooltip: 'datalens.formatOperations.extractRequestUrlAndQueryString',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'extractAuth',
      label: 'datalens.formatOperations.extractAuthentication',
      icon: 'shield',
      category: 'transform',
      tooltip: 'datalens.formatOperations.extractBearerTokensBasicAuthAnd',
      isPrimary: false,
      requiresValidPayload: false
    },
    {
      id: 'securityScan',
      label: 'datalens.formatOperations.securityAuditScan',
      icon: 'shield-alert',
      category: 'transform',
      tooltip: 'datalens.formatOperations.auditCurlCommandForExposedBearer',
      isPrimary: false,
      requiresValidPayload: false
    }
  ];

  getOperationsForFormat(formatId: string): OperationDefinition[] {
    if (formatId === 'json') {
      return this.jsonOperations;
    }
    if (formatId === 'yaml') {
      return this.yamlOperations;
    }
    if (formatId === 'xml') {
      return this.xmlOperations;
    }
    if (formatId === 'toml') {
      return this.tomlOperations;
    }
    if (formatId === 'csv') {
      return this.csvOperations;
    }
    if (formatId === 'curl') {
      return this.curlOperations;
    }
    return this.jsonOperations.filter(op => op.isPrimary);
  }

  getPrimaryOperations(formatId: string): OperationDefinition[] {
    return this.getOperationsForFormat(formatId).filter(op => op.isPrimary);
  }

  getSecondaryOperations(formatId: string): OperationDefinition[] {
    return this.getOperationsForFormat(formatId).filter(op => !op.isPrimary);
  }
}
