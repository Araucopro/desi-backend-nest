import { BadRequestException } from '@nestjs/common';
import { SalesService } from './sales.service';
import { CommerceOrder } from '../commerce/entities/commerce-order.entity';
import { ProductVariation } from '../products/entities/product-variation.entity';
import { User } from '../users/entities/user.entity';
import {
  Sale,
  SaleFmaPago,
  SaleStatus,
  SaleType,
} from './entities/sale.entity';
import { SaleItem } from './entities/sale-item.entity';
import { SaleFolioCounter } from './entities/sale-folio-counter.entity';
import {
  Payment,
  PaymentStatus,
} from '../cash-registers/entities/payment.entity';
import { Store } from '../stores/entities/store.entity';
import { StoreProduct } from '../relations/storeproduct/entities/storeproduct.entity';
import { InventoryService } from '../inventory/inventory.service';
import { InventoryMovementReason } from '../inventory/entities/inventory-movement.entity';
import { DispatchGuide } from '../dispatch-guides/entities/dispatch-guide.entity';
import { DispatchGuideReferenceItem } from '../dispatch-guides/entities/dispatch-guide-reference-item.entity';
import {
  DteDocument,
  DteDocumentStatus,
} from '../dte/entities/dte-document.entity';

function createManagerMock(
  initial: {
    sale?: any;
    folioCounter?: Partial<SaleFolioCounter> | null;
    stock?: number;
    storeHasOpenfacturaKey?: boolean;
    storeRequireClientForSale?: boolean;
    storeAllowNegativeStock?: boolean;
    dispatchGuides?: any[];
    consumedReferenceItems?: any[];
    payments?: any[];
    commerceOrders?: Partial<CommerceOrder>[];
    variants?: Partial<ProductVariation>[];
    sales?: any[];
  } = {},
) {
  const store = {
    storeID: 'store-1',
    tenantID: 'tenant-1',
    rut: '76123456-7',
    name: 'Tienda Demo',
    businessName: 'Tienda Demo SpA',
    address: 'Av. Siempre Viva 123',
    city: 'Santiago',
    phone: '+56 2 1234 5678',
    giro: 'VENTA AL POR MENOR',
    acteco: '479100',
    location: 'Santiago',
    hasOpenfacturaKey: initial.storeHasOpenfacturaKey ?? true,
    requireClientForSale: initial.storeRequireClientForSale ?? false,
    allowNegativeStock: initial.storeAllowNegativeStock ?? false,
  };
  const storeProduct = {
    storeProductID: 'sp-1',
    tenantID: 'tenant-1',
    stock: initial.stock ?? 10,
    priceCost: 400,
    priceList: 1190,
    variation: {
      variationID: 'var-1',
      sku: 'SKU-1',
      product: { name: 'Producto A' },
    },
  };
  let sale: Partial<Sale> | null = initial.sale ?? null;
  let folioCounter: Partial<SaleFolioCounter> | null =
    initial.folioCounter ?? null;
  const savedSales: Array<Partial<Sale>> = [];
  const savedItems: Array<Partial<SaleItem>> = [];
  const dispatchGuides: any[] = initial.dispatchGuides ?? [];
  const consumedReferenceItems: any[] = initial.consumedReferenceItems ?? [];

  function findSale(options?: { where?: Record<string, unknown> }) {
    const where = options?.where ?? {};
    if (where.saleID) {
      return sale && sale.saleID === where.saleID ? sale : null;
    }
    if (where.idempotencyKey) {
      return (
        savedSales.find(
          (item) => item.idempotencyKey === where.idempotencyKey,
        ) ?? (sale?.idempotencyKey === where.idempotencyKey ? sale : null)
      );
    }
    return sale;
  }

  const manager = {
    findOne: jest.fn(async (entity: unknown, criteria?: unknown) => {
      if (entity === Store) return store;
      if (entity === StoreProduct) return storeProduct;
      if (entity === SaleFolioCounter) return folioCounter;
      if (entity === Sale) {
        return findSale(criteria as { where?: Record<string, unknown> });
      }
      return null;
    }),
    createQueryBuilder: jest.fn((entity: unknown) => {
      if (entity === StoreProduct) {
        return {
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          setLock: jest.fn().mockReturnThis(),
          getOne: jest.fn(async () => storeProduct),
        };
      }
      return {};
    }),
    create: jest.fn((_entity: unknown, values: object) => ({ ...values })),
    save: jest.fn(async (entityOrArray: unknown) => {
      if (Array.isArray(entityOrArray)) {
        for (const entity of entityOrArray) {
          await manager.save(entity);
        }
        return entityOrArray;
      }
      const entity = entityOrArray as Record<string, unknown>;
      if (entity.saleType) {
        entity.saleID ??= 'sale-1';
        if (!savedSales.some((item) => item.saleID === entity.saleID)) {
          savedSales.push(entity as Partial<Sale>);
        }
        sale = entity as Partial<Sale>;
        return entity;
      }
      if (entity.currentFolio !== undefined) {
        folioCounter = entity as Partial<SaleFolioCounter>;
        return entity;
      }
      if (entity.unitPrice !== undefined) {
        entity.saleItemID ??= `item-${savedItems.length + 1}`;
        savedItems.push(entity as Partial<SaleItem>);
        return entity;
      }
      if (
        entity.dispatchGuideID &&
        entity.dteDocumentID &&
        entity.saleID &&
        !entity.dispatchGuideReferenceID
      ) {
        entity.dispatchGuideReferenceID = `ref-${entity.dispatchGuideID}`;
      }
      return entity;
    }),
    query: jest.fn().mockResolvedValue(undefined),
    getRepository: jest.fn((entity: unknown) => {
      if (entity === Sale) {
        return {
          findOne: async (options?: { where?: Record<string, unknown> }) =>
            findSale(options),
          createQueryBuilder: jest.fn().mockImplementation(() => {
            const builder: Record<string, jest.Mock> = {};
            const methods = [
              'leftJoinAndSelect',
              'where',
              'andWhere',
              'orderBy',
              'skip',
              'take',
            ];
            for (const method of methods) {
              builder[method] = jest.fn().mockReturnValue(builder);
            }
            builder.getManyAndCount = jest
              .fn()
              .mockResolvedValue([
                initial.sales ?? [],
                initial.sales?.length ?? 0,
              ]);
            return builder;
          }),
        };
      }
      if (entity === DispatchGuide) {
        return {
          find: jest.fn(async () => dispatchGuides),
        };
      }
      if (entity === DispatchGuideReferenceItem) {
        return {
          find: jest.fn(async () => consumedReferenceItems),
        };
      }
      if (entity === ProductVariation) {
        return { find: jest.fn(async () => initial.variants ?? []) };
      }
      if (entity === CommerceOrder) {
        return { find: jest.fn(async () => initial.commerceOrders ?? []) };
      }
      if (entity === Payment) {
        return {
          find: jest.fn(async () => initial.payments ?? []),
        };
      }
      return {};
    }),
  };

  return {
    manager,
    storeProduct,
    sale: () => sale,
    savedSales,
    savedItems,
    dispatchGuides,
    consumedReferenceItems,
  };
}

describe('SalesService', () => {
  const pricingService = {
    calculateCart: jest.fn(),
  };
  const dteService = {
    create: jest.fn(),
    reconcile: jest.fn(),
  };
  const dteMapperService = {
    mapSaleToDte: jest.fn(),
  };
  const financialMovementsService = {
    recordSaleNote: jest.fn().mockResolvedValue(undefined),
    removeSaleNote: jest.fn().mockResolvedValue(undefined),
  };

  let dataSource: { transaction: jest.Mock };
  let ctx: ReturnType<typeof createManagerMock>;

  beforeEach(() => {
    jest.clearAllMocks();
    ctx = createManagerMock();
    dataSource = { transaction: jest.fn((cb) => cb(ctx.manager)) };
    pricingService.calculateCart.mockImplementation(
      async (input: { items?: Array<{ quantity?: number }> }) => {
        const quantity = input.items?.[0]?.quantity ?? 1;
        return {
          items: [
            {
              storeProductID: 'sp-1',
              variationID: 'var-1',
              productID: 'product-1',
              productName: 'Producto A',
              sku: 'SKU-1',
              quantity,
              finalUnitPrice: 1190,
              unitCost: 400,
              lineTotal: 1190 * quantity,
              basePrice: 1190 * quantity,
              discountsApplied: [],
              breakdown: [],
            },
          ],
          totals: {
            subtotal: 1190 * quantity,
            discount: 0,
            total: 1190 * quantity,
          },
          pricingContext: { storeID: 'store-1' },
        };
      },
    );
    dteService.create.mockResolvedValue({
      dteDocumentID: 'dte-1',
      TOKEN: 'token-1',
      FOLIO: 123,
      STATUS: DteDocumentStatus.EMITIDO,
    });
    dteMapperService.mapSaleToDte.mockReturnValue({} as any);
  });

  function createService() {
    return new SalesService(
      {} as any,
      {} as any,
      {} as any,
      dataSource as any,
      pricingService as any,
      dteService as any,
      dteMapperService as any,
      financialMovementsService as any,
      new InventoryService(undefined as any),
    );
  }

  function notaVentaDto() {
    return {
      saleType: SaleType.NOTA_VENTA,
      fmaPago: SaleFmaPago.CONTADO,
      items: [{ storeProductID: 'sp-1', quantity: 1 }],
    };
  }

  it('creates a nota de venta with stock movement, folio and ledger', async () => {
    const service = createService();

    const result = await service.create(
      'store-1',
      undefined,
      notaVentaDto() as any,
    );

    const sale = ctx.sale();
    expect(sale).toMatchObject({
      saleType: SaleType.NOTA_VENTA,
      status: SaleStatus.EMITIDA,
      folio: 1,
      subtotal: 1190,
      discount: 0,
      total: 1190,
      netTotal: 1000,
      taxTotal: 190,
      cogsTotal: 400,
    });
    expect(pricingService.calculateCart).toHaveBeenCalledTimes(1);
    expect(pricingService.calculateCart.mock.calls[0][0]).not.toHaveProperty(
      'manualDiscount',
    );
    expect(ctx.storeProduct.stock).toBe(9);
    expect(ctx.savedItems).toHaveLength(1);
    expect(ctx.savedItems[0]).toMatchObject({
      storeProductID: 'sp-1',
      quantity: 1,
      unitPrice: 1190,
      unitCost: 400,
      lineTotal: 1190,
    });
    expect(financialMovementsService.recordSaleNote).toHaveBeenCalledWith(
      ctx.manager,
      expect.objectContaining({
        storeID: 'store-1',
        netTotal: 1000,
        taxTotal: 190,
        cogsTotal: 400,
      }),
    );
    expect(dteService.create).not.toHaveBeenCalled();
    expect(result.dte).toBeNull();
    expect(result.sale.payments).toEqual([]);
  });

  it('returns payment details in sale detail and lists', async () => {
    const paymentMethod = {
      paymentMethodID: 'bank-transfer-method',
      code: 'BANK_TRANSFER',
      name: 'Transferencia',
      type: 'BANK_TRANSFER',
      affectsCash: false,
      active: true,
    };
    const sale = {
      saleID: 'sale-with-transfer',
      storeID: 'store-1',
      items: [],
      store: { storeID: 'store-1' },
      dteDocument: null,
    };
    const payment = {
      paymentID: 'payment-1',
      tenantID: 'tenant-1',
      saleID: sale.saleID,
      sessionID: 'session-1',
      paymentMethodID: paymentMethod.paymentMethodID,
      paymentMethod,
      amount: 99900,
      status: PaymentStatus.COMPLETED,
      paidAt: new Date('2026-10-01T00:16:59.000Z'),
      authorizationCode: null,
      transactionID: null,
      reference: 'TRANSFER-001',
    };
    ctx = createManagerMock({ sale, sales: [sale], payments: [payment] });
    dataSource.transaction.mockImplementation((callback) =>
      callback(ctx.manager),
    );
    const service = createService();

    const detail = await service.findOne(sale.saleID, 'store-1');
    const list = await service.findAll('store-1', {} as any);

    expect(detail.sale.payments).toMatchObject([
      {
        paymentID: 'payment-1',
        paymentMethodID: 'bank-transfer-method',
        paymentMethod: {
          code: 'BANK_TRANSFER',
          name: 'Transferencia',
          type: 'BANK_TRANSFER',
        },
        amount: 99900,
        status: PaymentStatus.COMPLETED,
        reference: 'TRANSFER-001',
      },
    ]);
    expect(list.sales[0].sale.payments).toEqual(detail.sale.payments);
    expect(detail.sale.commerce).toBeNull();
    expect(list.sales[0].sale.commerce).toBeNull();
  });

  it('exposes existing web orders in detail and mixed lists without creating cash payments', async () => {
    const webSale = {
      saleID: 'web-sale',
      tenantID: 'tenant-1',
      storeID: 'store-1',
      items: [{ saleItemID: 'item-1', variationID: 'var-1', sku: 'SKU-1' }],
      store: { storeID: 'store-1' },
    };
    const posSale = { ...webSale, saleID: 'pos-sale' };
    ctx = createManagerMock({
      sale: webSale,
      sales: [webSale, posSale],
      variants: [{ variationID: 'var-1', variation: '43', subVariation: 'Negro' }],
      commerceOrders: [
        {
          saleID: webSale.saleID,
          paymentProvider: 'mercadopago',
          isTest: true,
          customerDetails: {
            phone: '+56912345678',
            shipping: { street: 'Calle 1', comuna: 'Buin', region: 'Metropolitana' },
            notes: 'Dejar en porteria',
          },
        },
      ],
    });
    dataSource.transaction.mockImplementation((callback) =>
      callback(ctx.manager),
    );
    const service = createService();
    const detail = await service.findOne(webSale.saleID, 'store-1');
    const list = await service.findAll('store-1', {} as any);
    expect(detail.sale.commerce).toEqual({
      origin: 'WEB',
      paymentProvider: 'mercadopago',
      isTest: true,
      customerDetails: {
        phone: '+56912345678',
        shipping: { street: 'Calle 1', comuna: 'Buin', region: 'Metropolitana' },
        notes: 'Dejar en porteria',
      },
    });
    expect(detail.sale.items[0]).toMatchObject({ size: '43', color: 'Negro' });
    expect(list.sales[0].sale.commerce).toEqual({
      origin: 'WEB', paymentProvider: 'mercadopago', isTest: true,
    });
    expect(list.sales[1].sale.commerce).toBeNull();
    expect(detail.sale.payments).toEqual([]);
    expect(ctx.manager.save).not.toHaveBeenCalled();
    expect(financialMovementsService.recordSaleNote).not.toHaveBeenCalled();
  });

  it('forwards a manual discount to the pricing engine with the authenticated user', async () => {
    const service = createService();
    const dto = { ...notaVentaDto(), manualDiscount: 10 };

    await service.create('store-1', undefined, dto as any, 'user-1');

    expect(pricingService.calculateCart).toHaveBeenCalledWith(
      expect.objectContaining({
        userID: 'user-1',
        manualDiscount: 10,
      }),
      ctx.manager,
    );
  });

  it('persists automatic offer discounts from calculatePrice without manual discount', async () => {
    pricingService.calculateCart.mockResolvedValue({
      items: [
        {
          storeProductID: 'sp-1',
          variationID: 'var-1',
          productID: 'product-1',
          productName: 'Producto A',
          sku: 'SKU-1',
          quantity: 1,
          finalUnitPrice: 1071,
          unitCost: 400,
          lineTotal: 1071,
          basePrice: 1190,
          discountsApplied: [],
          breakdown: [],
        },
      ],
      totals: { subtotal: 1190, discount: 119, total: 1071 },
      pricingContext: { storeID: 'store-1' },
    });
    const service = createService();

    const result = await service.create(
      'store-1',
      undefined,
      notaVentaDto() as any,
    );

    const sale = ctx.sale();
    expect(sale).toMatchObject({
      saleType: SaleType.NOTA_VENTA,
      status: SaleStatus.EMITIDA,
      folio: 1,
      subtotal: 1190,
      discount: 119,
      total: 1071,
      netTotal: 900,
      taxTotal: 171,
      cogsTotal: 400,
    });
    expect(pricingService.calculateCart).toHaveBeenCalledTimes(1);
    expect(pricingService.calculateCart.mock.calls[0][0]).not.toHaveProperty(
      'manualDiscount',
    );
    expect(ctx.savedItems[0]).toMatchObject({
      storeProductID: 'sp-1',
      quantity: 1,
      unitPrice: 1071,
      unitCost: 400,
      lineTotal: 1071,
    });
    expect(result.dte).toBeNull();
  });

  it('reuses an existing nota de venta by idempotency key', async () => {
    ctx = createManagerMock({
      sale: {
        saleID: 'sale-1',
        storeID: 'store-1',
        idempotencyKey: 'idem-1',
        saleType: SaleType.NOTA_VENTA,
        status: SaleStatus.EMITIDA,
        total: 1190,
      },
    });
    dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
    const service = createService();

    const result = await service.create(
      'store-1',
      'idem-1',
      notaVentaDto() as any,
    );

    expect(result.sale.saleID).toBe('sale-1');
    expect(ctx.storeProduct.stock).toBe(10);
    expect(financialMovementsService.recordSaleNote).not.toHaveBeenCalled();
  });

  it('emits a factura through DteService and persists the sale linked to the DTE', async () => {
    const service = createService();
    const dto = {
      saleType: SaleType.FACTURA,
      fmaPago: SaleFmaPago.CREDIT,
      receiver: { rut: '66666666-6', name: 'Cliente SpA' },
      items: [{ storeProductID: 'sp-1', quantity: 1 }],
    };

    const result = await service.create('store-1', undefined, dto as any);

    expect(dteMapperService.mapSaleToDte).toHaveBeenCalledWith(
      expect.objectContaining({ total: 1190, netTotal: 1000, taxTotal: 190 }),
      { documentType: 33 },
    );
    expect(dteService.create).toHaveBeenCalledWith(
      'store-1',
      undefined,
      {},
      {
        reserveStock: true,
      },
    );
    expect(ctx.sale()).toMatchObject({
      saleType: SaleType.FACTURA,
      dteDocumentID: 'dte-1',
      folio: 123,
      total: 1190,
    });
    expect(ctx.storeProduct.stock).toBe(10);
    expect(financialMovementsService.recordSaleNote).not.toHaveBeenCalled();
    expect(result.dte).toMatchObject({
      dteDocumentID: 'dte-1',
      FOLIO: 123,
      STATUS: DteDocumentStatus.EMITIDO,
    });
  });

  it('emits a factura referencing dispatch guides without reserving stock and persists the references', async () => {
    ctx = createManagerMock({
      dispatchGuides: [
        {
          dispatchGuideID: 'dg-1',
          storeID: 'store-1',
          status: 'EMITIDA',
          folio: 100,
          dteDocumentID: 'dte-guide-1',
          issueDate: new Date('2026-08-25T00:00:00.000Z'),
          items: [
            {
              variationID: 'var-1',
              quantity: 1,
            },
          ],
        },
      ],
    });
    dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
    const service = createService();
    const dto = {
      saleType: SaleType.FACTURA,
      fmaPago: SaleFmaPago.CONTADO,
      receiver: { rut: '66666666-6', name: 'Cliente SpA' },
      items: [{ storeProductID: 'sp-1', quantity: 1 }],
      dispatchGuideIDs: ['dg-1'],
    };

    const result = await service.create('store-1', undefined, dto as any);

    expect(dteMapperService.mapSaleToDte).toHaveBeenCalledWith(
      expect.anything(),
      {
        documentType: 33,
        references: [
          {
            NroLinRef: 1,
            TpoDocRef: 52,
            FolioRef: 100,
            FchRef: '2026-08-25',
            RazonRef: 'Guía de despacho',
          },
        ],
      },
    );
    expect(dteService.create).toHaveBeenCalledWith(
      'store-1',
      undefined,
      {},
      {
        reserveStock: false,
        cogsTotalOverride: 400,
      },
    );
    expect(ctx.storeProduct.stock).toBe(10);
    expect(ctx.sale()).toMatchObject({
      saleType: SaleType.FACTURA,
      dteDocumentID: 'dte-1',
    });
    expect(
      ctx.manager.save.mock.calls.some(
        ([entity]) =>
          Array.isArray(entity) &&
          entity.some(
            (record: {
              dispatchGuideReferenceID?: string;
              variationID?: string;
              quantity?: number;
            }) =>
              Boolean(record.dispatchGuideReferenceID) &&
              record.variationID === 'var-1' &&
              record.quantity === 1,
          ),
      ),
    ).toBe(true);
    expect(
      ctx.savedSales.some(
        (record) =>
          (record as { dteDocumentID?: string }).dteDocumentID === 'dte-1',
      ),
    ).toBe(true);
    expect(result.dte).toMatchObject({
      dteDocumentID: 'dte-1',
      STATUS: DteDocumentStatus.EMITIDO,
    });
  });

  it('rejects a sale when dispatch guide coverage is insufficient', async () => {
    ctx = createManagerMock({
      dispatchGuides: [
        {
          dispatchGuideID: 'dg-1',
          storeID: 'store-1',
          status: 'EMITIDA',
          folio: 100,
          dteDocumentID: 'dte-guide-1',
          issueDate: new Date('2026-08-25T00:00:00.000Z'),
          items: [
            {
              variationID: 'var-1',
              quantity: 1,
            },
          ],
        },
      ],
    });
    dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
    const service = createService();
    const dto = {
      saleType: SaleType.FACTURA,
      fmaPago: SaleFmaPago.CONTADO,
      receiver: { rut: '66666666-6', name: 'Cliente SpA' },
      items: [{ storeProductID: 'sp-1', quantity: 2 }],
      dispatchGuideIDs: ['dg-1'],
    };

    await expect(
      service.create('store-1', undefined, dto as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dteService.create).not.toHaveBeenCalled();
  });

  it('rejects a sale when accumulated dispatch guide consumption is exhausted', async () => {
    ctx = createManagerMock({
      dispatchGuides: [
        {
          dispatchGuideID: 'dg-1',
          storeID: 'store-1',
          status: 'EMITIDA',
          folio: 100,
          dteDocumentID: 'dte-guide-1',
          issueDate: new Date('2026-08-25T00:00:00.000Z'),
          items: [{ variationID: 'var-1', quantity: 1 }],
        },
      ],
      consumedReferenceItems: [
        {
          dispatchGuideID: 'dg-1',
          variationID: 'var-1',
          quantity: 1,
        },
      ],
    });
    dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
    const service = createService();
    const dto = {
      saleType: SaleType.FACTURA,
      fmaPago: SaleFmaPago.CONTADO,
      receiver: { rut: '66666666-6', name: 'Cliente SpA' },
      items: [{ storeProductID: 'sp-1', quantity: 1 }],
      dispatchGuideIDs: ['dg-1'],
    };

    await expect(
      service.create('store-1', undefined, dto as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dteService.create).not.toHaveBeenCalled();
  });

  it('does not duplicate consumption when an electronic sale already exists by idempotency key', async () => {
    ctx = createManagerMock({
      sale: {
        saleID: 'sale-1',
        storeID: 'store-1',
        tenantID: 'tenant-1',
        saleType: SaleType.FACTURA,
        status: SaleStatus.EMITIDA,
        fmaPago: SaleFmaPago.CONTADO,
        folio: 123,
        issueDate: new Date('2026-08-25'),
        receiver: { rut: '66666666-6', name: 'Cliente SpA' },
        subtotal: 1190,
        discount: 0,
        netTotal: 1000,
        taxTotal: 190,
        total: 1190,
        cogsTotal: 400,
        dteDocumentID: 'dte-1',
        idempotencyKey: 'idem-e',
        items: [],
        dteDocument: {
          dteDocumentID: 'dte-1',
          token: 'token-1',
          folio: 123,
          status: DteDocumentStatus.EMITIDO,
        },
      },
    });
    dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
    const service = createService();
    const dto = {
      saleType: SaleType.FACTURA,
      fmaPago: SaleFmaPago.CONTADO,
      receiver: { rut: '66666666-6', name: 'Cliente SpA' },
      items: [{ storeProductID: 'sp-1', quantity: 1 }],
      dispatchGuideIDs: ['dg-1'],
    };

    const result = await service.create('store-1', 'idem-e', dto as any);

    expect(dteService.create).not.toHaveBeenCalled();
    expect(result.sale.saleID).toBe('sale-1');
    expect(ctx.savedSales.length).toBe(0);
    expect(
      ctx.manager.save.mock.calls.some(
        ([entity]) =>
          Array.isArray(entity) &&
          entity.some(
            (record: { dispatchGuideReferenceID?: string }) =>
              record.dispatchGuideReferenceID,
          ),
      ),
    ).toBe(false);
  });

  it('rejects a factura without receiver before calling DTE', async () => {
    const service = createService();
    const dto = {
      saleType: SaleType.FACTURA,
      fmaPago: SaleFmaPago.CONTADO,
      items: [{ storeProductID: 'sp-1', quantity: 1 }],
    };

    await expect(
      service.create('store-1', undefined, dto as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dteService.create).not.toHaveBeenCalled();
  });

  it('converts a nota de venta without reserving stock again and replaces the ledger', async () => {
    const sale = {
      saleID: 'sale-1',
      storeID: 'store-1',
      tenantID: 'tenant-1',
      saleType: SaleType.NOTA_VENTA,
      status: SaleStatus.EMITIDA,
      fmaPago: SaleFmaPago.CONTADO,
      folio: 1,
      issueDate: new Date('2026-08-06'),
      receiver: { rut: '66666666-6', name: 'Cliente' },
      subtotal: 1190,
      discount: 0,
      netTotal: 1000,
      taxTotal: 190,
      total: 1190,
      cogsTotal: 400,
      items: [
        {
          saleItemID: 'item-1',
          productName: 'Producto A',
          sku: 'SKU-1',
          quantity: 1,
          unitPrice: 1190,
          lineTotal: 1190,
        },
      ],
      store: {
        storeID: 'store-1',
        tenantID: 'tenant-1',
        rut: '76123456-7',
        name: 'Tienda Demo',
        location: 'Santiago',
      },
    };
    ctx = createManagerMock({ sale });
    dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
    dteService.create.mockResolvedValue({
      dteDocumentID: 'dte-9',
      TOKEN: 'token-9',
      FOLIO: 999,
      STATUS: DteDocumentStatus.EMITIDO,
    });
    const service = createService();

    const result = await service.convert('sale-1', 'store-1');

    expect(dteMapperService.mapSaleToDte).toHaveBeenCalledWith(
      expect.objectContaining({
        saleID: 'sale-1',
        saleType: SaleType.NOTA_VENTA,
      }),
      { documentType: 33 },
    );
    expect(dteService.create).toHaveBeenCalledWith(
      'store-1',
      'sale-1',
      {},
      {
        reserveStock: false,
        saleID: 'sale-1',
      },
    );
    expect(ctx.sale()).toMatchObject({
      status: SaleStatus.CONVERTIDA,
      dteDocumentID: 'dte-9',
      folio: 999,
    });
    expect(financialMovementsService.removeSaleNote).toHaveBeenCalledWith(
      ctx.manager,
      'sale-1',
    );
    expect(result.dte).toMatchObject({
      dteDocumentID: 'dte-9',
      STATUS: DteDocumentStatus.EMITIDO,
    });
  });

  it('is idempotent when the nota de venta is already converted', async () => {
    const sale = {
      saleID: 'sale-1',
      storeID: 'store-1',
      tenantID: 'tenant-1',
      saleType: SaleType.NOTA_VENTA,
      status: SaleStatus.CONVERTIDA,
      total: 1190,
      dteDocument: {
        dteDocumentID: 'dte-1',
        token: 'token-1',
        folio: 123,
        status: DteDocumentStatus.EMITIDO,
        saleID: 'sale-1',
      },
    };
    ctx = createManagerMock({ sale });
    dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
    const service = createService();

    const result = await service.convert('sale-1', 'store-1');

    expect(dteService.create).not.toHaveBeenCalled();
    expect(result.dte).toMatchObject({
      dteDocumentID: 'dte-1',
      STATUS: DteDocumentStatus.EMITIDO,
    });
  });

  describe('hasOpenfacturaKey validation', () => {
    it('rejects BOLETA creation if store does not have openfactura key configured', async () => {
      ctx = createManagerMock({ storeHasOpenfacturaKey: false });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const service = createService();

      const dto = {
        saleType: SaleType.BOLETA,
        fmaPago: SaleFmaPago.CONTADO,
        items: [{ storeProductID: 'sp-1', quantity: 1 }],
      };

      await expect(
        service.create('store-1', undefined, dto as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects FACTURA creation if store does not have openfactura key configured', async () => {
      ctx = createManagerMock({ storeHasOpenfacturaKey: false });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const service = createService();

      const dto = {
        saleType: SaleType.FACTURA,
        fmaPago: SaleFmaPago.CONTADO,
        receiver: { rut: '76123456-7', name: 'Empresa SpA' },
        items: [{ storeProductID: 'sp-1', quantity: 1 }],
      };

      await expect(
        service.create('store-1', undefined, dto as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows NOTA_VENTA creation even if store has hasOpenfacturaKey false', async () => {
      ctx = createManagerMock({ storeHasOpenfacturaKey: false });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const service = createService();

      const dto = {
        saleType: SaleType.NOTA_VENTA,
        fmaPago: SaleFmaPago.CONTADO,
        items: [{ storeProductID: 'sp-1', quantity: 1 }],
      };

      const result = await service.create('store-1', undefined, dto as any);
      expect(result.sale.saleType).toBe(SaleType.NOTA_VENTA);
      expect(result.sale.status).toBe(SaleStatus.EMITIDA);
    });

    it('rejects conversion of NOTA_VENTA to DTE if store does not have openfactura key configured', async () => {
      const sale = {
        saleID: 'sale-1',
        storeID: 'store-1',
        tenantID: 'tenant-1',
        saleType: SaleType.NOTA_VENTA,
        status: SaleStatus.EMITIDA,
        total: 1190,
        fmaPago: SaleFmaPago.CONTADO,
        items: [
          {
            storeProductID: 'sp-1',
            quantity: 1,
            variationID: 'var-1',
            sku: 'SKU-1',
            productName: 'Producto A',
            unitPrice: 1190,
            lineTotal: 1190,
          },
        ],
      };
      ctx = createManagerMock({ sale, storeHasOpenfacturaKey: false });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const service = createService();

      await expect(service.convert('sale-1', 'store-1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('store sale flags', () => {
    function createServiceWithClients(clientsService: unknown) {
      return new SalesService(
        {} as any,
        {} as any,
        {} as any,
        dataSource as any,
        pricingService as any,
        dteService as any,
        dteMapperService as any,
        financialMovementsService as any,
        new InventoryService(undefined as any),
        clientsService as any,
      );
    }

    it('rejects a nota de venta without client when the store requires one', async () => {
      ctx = createManagerMock({ storeRequireClientForSale: true });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const service = createService();

      await expect(
        service.create('store-1', undefined, notaVentaDto() as any),
      ).rejects.toThrow(
        'Esta tienda exige asociar un cliente registrado a toda venta',
      );
      expect(ctx.sale()).toBeNull();
      expect(ctx.storeProduct.stock).toBe(10);
    });

    it('rejects a boleta without client when the store requires one', async () => {
      ctx = createManagerMock({ storeRequireClientForSale: true });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const service = createService();
      const dto = {
        saleType: SaleType.BOLETA,
        fmaPago: SaleFmaPago.CONTADO,
        items: [{ storeProductID: 'sp-1', quantity: 1 }],
      };

      await expect(
        service.create('store-1', undefined, dto as any),
      ).rejects.toThrow(BadRequestException);
      expect(dteService.create).not.toHaveBeenCalled();
    });

    it('accepts a sale with an explicit client when the store requires one', async () => {
      ctx = createManagerMock({ storeRequireClientForSale: true });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const service = createService();
      const dto = { ...notaVentaDto(), clientID: 'client-1' };

      const result = await service.create('store-1', undefined, dto as any);

      expect(result.sale.clientID).toBe('client-1');
    });

    it('accepts a sale when the receiver rut resolves to a registered client', async () => {
      ctx = createManagerMock({ storeRequireClientForSale: true });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const clientsService = {
        findOne: jest.fn(),
        findOrCreate: jest.fn().mockResolvedValue({
          clientID: 'client-9',
          rut: '66666666-6',
          name: 'Cliente SpA',
        }),
      };
      const service = createServiceWithClients(clientsService);
      const dto = {
        ...notaVentaDto(),
        receiver: { rut: '66666666-6', name: 'Cliente SpA' },
      };

      const result = await service.create('store-1', undefined, dto as any);

      expect(clientsService.findOrCreate).toHaveBeenCalledWith(
        'tenant-1',
        expect.objectContaining({ rut: '66666666-6' }),
        ctx.manager,
      );
      expect(result.sale.clientID).toBe('client-9');
    });

    it('keeps the current behavior for stores without the client flag', async () => {
      const service = createService();

      const result = await service.create(
        'store-1',
        undefined,
        notaVentaDto() as any,
      );

      expect(result.sale.clientID).toBeNull();
      expect(ctx.storeProduct.stock).toBe(9);
    });

    it('propagates allowNegativeStock to the nota de venta reservation', async () => {
      ctx = createManagerMock({ storeAllowNegativeStock: true });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const reserveStockSpy = jest.spyOn(
        InventoryService.prototype,
        'reserveStock',
      );
      const service = createService();

      try {
        await service.create('store-1', undefined, notaVentaDto() as any);

        expect(reserveStockSpy).toHaveBeenCalledWith(
          ctx.manager,
          'store-1',
          expect.any(Array),
          expect.any(String),
          undefined,
          InventoryMovementReason.SALE,
          true,
        );
      } finally {
        reserveStockSpy.mockRestore();
      }
    });

    it('does not allow negative stock when the flag is off', async () => {
      ctx = createManagerMock({ stock: 0 });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const service = createService();
      const dto = {
        ...notaVentaDto(),
        items: [{ storeProductID: 'sp-1', quantity: 1 }],
      };

      await expect(
        service.create('store-1', undefined, dto as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('leaves negative stock when the flag is on', async () => {
      ctx = createManagerMock({ stock: 0, storeAllowNegativeStock: true });
      dataSource.transaction.mockImplementation((cb) => cb(ctx.manager));
      const service = createService();
      const dto = {
        ...notaVentaDto(),
        items: [{ storeProductID: 'sp-1', quantity: 1 }],
      };

      const result = await service.create('store-1', undefined, dto as any);

      expect(result.sale.total).toBe(1190);
      expect(ctx.storeProduct.stock).toBe(-1);
    });
  });

  describe('cash register payments (Hito 2)', () => {
    function createServiceWithPayments(paymentsService: unknown) {
      return new SalesService(
        {} as any,
        {} as any,
        {} as any,
        dataSource as any,
        pricingService as any,
        dteService as any,
        dteMapperService as any,
        financialMovementsService as any,
        new InventoryService(undefined as any),
        undefined as any,
        undefined as any,
        undefined as any,
        undefined as any,
        paymentsService as any,
      );
    }

    it('cobra la venta contra la sesión de caja informada', async () => {
      const paymentsService = {
        resolveSalePayments: jest.fn().mockResolvedValue({
          tenantID: 'tenant-1',
          session: { sessionID: 'session-1' },
          lines: [],
          total: 1190,
        }),
        persistSalePayments: jest.fn().mockResolvedValue({
          payments: [],
          cashMovements: [],
        }),
      };
      const service = createServiceWithPayments(paymentsService);

      const dto = {
        ...notaVentaDto(),
        cashRegisterID: 'register-1',
        payments: [{ paymentMethodID: 'method-1', amount: 1190 }],
      };

      await service.create('store-1', undefined, dto as any, 'user-1');

      expect(paymentsService.resolveSalePayments).toHaveBeenCalledWith(
        ctx.manager,
        expect.objectContaining({
          storeID: 'store-1',
          saleTotal: 1190,
          cashRegisterID: 'register-1',
          lock: true,
        }),
      );
      expect(paymentsService.persistSalePayments).toHaveBeenCalledWith(
        ctx.manager,
        expect.objectContaining({ session: { sessionID: 'session-1' } }),
        { saleID: expect.any(String), createdByUserID: 'user-1' },
      );
      expect(ctx.sale()).toMatchObject({
        cashRegisterSessionID: 'session-1',
      });
    });

    it('no consulta caja cuando la venta no informa sesión ni pagos', async () => {
      const paymentsService = {
        resolveSalePayments: jest.fn(),
        persistSalePayments: jest.fn(),
      };
      const service = createServiceWithPayments(paymentsService);

      await service.create('store-1', undefined, notaVentaDto() as any);

      expect(paymentsService.resolveSalePayments).not.toHaveBeenCalled();
      expect(paymentsService.persistSalePayments).not.toHaveBeenCalled();
      expect(ctx.sale()).toMatchObject({ cashRegisterSessionID: null });
    });
  });
});

describe('SalesService commerce transaction', () => {
  function setupCommerce() {
    const ctx = createManagerMock({
      storeHasOpenfacturaKey: false,
      storeAllowNegativeStock: true,
    });
    const original = ctx.manager.getRepository.getMockImplementation()!;
    ctx.manager.getRepository.mockImplementation((entity) =>
      entity === User
        ? ({
            findOne: jest.fn(async () => ({ userID: 'system-user' })),
          } as never)
        : original(entity),
    );
    const pricing = {
      calculateCart: jest.fn(async () => ({
        items: [
          {
            storeProductID: 'sp-1',
            variationID: 'var-1',
            productName: 'Producto A',
            sku: 'SKU-1',
            quantity: 1,
            finalUnitPrice: 1190,
            unitCost: 400,
            lineTotal: 1190,
            basePrice: 1190,
          },
        ],
        totals: { subtotal: 1190, discount: 0, total: 1190 },
      })),
    };
    const financial = {
      recordSaleNote: jest.fn().mockResolvedValue(undefined),
    };
    const inventory = { reserveStock: jest.fn().mockResolvedValue(400) };
    const dte = { create: jest.fn() };
    const payments = {
      resolveSalePayments: jest.fn(),
      persistSalePayments: jest.fn(),
    };
    const dataSource = { transaction: jest.fn() };
    const context = { getTenantId: () => 'tenant-1' };
    const service = new SalesService(
      {} as never,
      {} as never,
      {} as never,
      dataSource as never,
      pricing as never,
      dte as never,
      {} as never,
      financial as never,
      inventory as never,
      undefined,
      context as never,
      undefined,
      undefined,
      payments as never,
    );
    return {
      ...ctx,
      service,
      financial,
      inventory,
      dte,
      payments,
      dataSource,
      pricing,
    };
  }
  const input = {
    items: [{ storeProductID: 'sp-1', quantity: 1 }],
    receiver: {
      name: 'Cliente Web',
      email: 'web@example.test',
      address: 'Calle 123',
      city: 'Temuco',
    },
  };

  it('stores buyer data and uses the supplied transaction for note, stock and income without Haulmer or a cash session', async () => {
    const ctx = setupCommerce();
    const result = await ctx.service.createCommerceSale(
      ctx.manager as never,
      'store-1',
      input,
      'commerce-key',
      1190,
    );
    expect(result.sale).toMatchObject({
      saleType: SaleType.NOTA_VENTA,
      fmaPago: SaleFmaPago.CONTADO,
      userID: 'system-user',
      receiver: input.receiver,
      cashRegisterSessionID: null,
    });
    expect(ctx.dataSource.transaction).not.toHaveBeenCalled();
    expect(ctx.dte.create).not.toHaveBeenCalled();
    expect(ctx.payments.resolveSalePayments).not.toHaveBeenCalled();
    expect(ctx.inventory.reserveStock).toHaveBeenCalledWith(
      ctx.manager,
      'store-1',
      [{ variationID: 'var-1', QtyItem: 1 }],
      expect.any(String),
      'tenant-1',
      InventoryMovementReason.SALE,
      false,
    );
    expect(ctx.financial.recordSaleNote).toHaveBeenCalledWith(
      ctx.manager,
      expect.objectContaining({ tenantID: 'tenant-1', storeID: 'store-1' }),
    );
  });

  it('rejects a paid total that differs from ERP pricing before changing sale, stock or ledger', async () => {
    const ctx = setupCommerce();
    await expect(
      ctx.service.createCommerceSale(
        ctx.manager as never,
        'store-1',
        input,
        'commerce-key',
        1,
      ),
    ).rejects.toThrow('monto pagado');
    expect(ctx.savedSales).toHaveLength(0);
    expect(ctx.inventory.reserveStock).not.toHaveBeenCalled();
    expect(ctx.financial.recordSaleNote).not.toHaveBeenCalled();
  });
  it('passes the active sale manager to pricing without acquiring a second transaction', async () => {
    const ctx = setupCommerce();
    await ctx.service.createCommerceSale(
      ctx.manager as never,
      'store-1',
      input,
      'commerce-key',
      1190,
    );
    expect(ctx.pricing.calculateCart).toHaveBeenCalledWith(
      expect.anything(),
      ctx.manager,
    );
  });
});
