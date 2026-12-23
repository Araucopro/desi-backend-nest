import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PricingService } from './pricing.service';
import { Product } from '../products/entities/product.entity';
import { PriceHistory } from './entities/price-history.entity';
import { OfferService } from './offer.service';
import { sortOffers } from './offer-engine';
import { MarginValidator } from './validators/margin.validator';
import { UserDiscountValidator } from './validators/user-discount.validator';
import {
  DiscountScope,
  DiscountType,
  OfferTargetScope,
  SpecialOffer,
} from './entities/special-offer.entity';
import { StoreProduct } from '../relations/storeproduct/entities/storeproduct.entity';
import { StoreType } from '../stores/entities/store.entity';
import { Sale, SaleFmaPago, SaleType } from '../sales/entities/sale.entity';
import { SaleItem } from '../sales/entities/sale-item.entity';
import { buildPreparedSale } from '../sales/sales-engine';
import { validateReturnRequest } from '../returns/returns-engine';
import { ReturnType } from '../returns/entities/return.entity';

describe('PricingService', () => {
  let service: PricingService;
  let manager: {
    findOne: jest.Mock;
    find: jest.Mock;
  };
  let dataSource: {
    transaction: jest.Mock;
    manager: typeof manager;
  };
  let offerService: {
    getApplicableOffers: jest.Mock;
    getApplicableStoreProductIDs: jest.Mock;
    getApplicableOffersForItems: jest.Mock;
  };
  let userDiscountValidator: { validate: jest.Mock };
  let marginValidator: { validate: jest.Mock };
  let priceHistoryRepository: { createQueryBuilder: jest.Mock };

  function storeProduct(partial: Partial<StoreProduct> = {}): StoreProduct {
    return {
      storeProductID: partial.storeProductID ?? 'sp-1',
      tenantID: 'tenant-1',
      priceCost: partial.priceCost ?? 100,
      priceList: partial.priceList ?? 1000,
      stock: 10,
      store: {
        storeID: 'store-1',
        type: StoreType.FRANCHISE,
      } as StoreProduct['store'],
      variation: {
        variationID: 'variation-1',
        sku: 'SKU-1',
        product: {
          productID: 'product-1',
          name: 'Producto A',
          brand: 'MarcaX',
          category: { categoryID: 'category-1' },
        },
      } as StoreProduct['variation'],
      ...partial,
    } as StoreProduct;
  }

  function offer(partial: Partial<SpecialOffer>): SpecialOffer {
    return {
      offerID: 'offer-1',
      tenantID: 'tenant-1',
      targetScope: OfferTargetScope.STORE,
      storeProductID: null,
      storeID: 'store-1',
      includeSubcategories: true,
      priority: 0,
      description: 'Promo',
      discountType: DiscountType.PERCENTAGE,
      value: 10,
      scope: DiscountScope.UNIT,
      exclusive: false,
      allowBelowMargin: false,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      isActive: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      productTargets: [],
      bundleItems: [],
      ...partial,
    } as SpecialOffer;
  }

  beforeEach(async () => {
    manager = {
      findOne: jest.fn(),
      find: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn((cb) => cb(manager)),
      manager,
    };
    offerService = {
      getApplicableOffers: jest.fn(),
      getApplicableStoreProductIDs: jest.fn(),
      getApplicableOffersForItems: jest.fn(),
    };
    userDiscountValidator = {
      validate: jest.fn(),
    };
    marginValidator = {
      validate: jest.fn(),
    };
    priceHistoryRepository = {
      createQueryBuilder: jest.fn(),
    };
    marginValidator.validate.mockImplementation(
      (priceCost: number, finalPrice: number) => {
        const minAllowed = (priceCost || 0) * 1.1;
        if (finalPrice < minAllowed) {
          throw new BadRequestException(
            'Violación de margen: precio final por debajo del mínimo permitido',
          );
        }
      },
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PricingService,
        {
          provide: getRepositoryToken(PriceHistory),
          useValue: priceHistoryRepository,
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
        {
          provide: OfferService,
          useValue: offerService,
        },
        {
          provide: MarginValidator,
          useValue: marginValidator,
        },
        {
          provide: UserDiscountValidator,
          useValue: userDiscountValidator,
        },
      ],
    }).compile();

    service = module.get<PricingService>(PricingService);
  });

  function mockSingleLineStoreProduct(row: StoreProduct) {
    manager.findOne.mockResolvedValue(row);
    manager.find.mockResolvedValue([row]);
  }

  it('records automatic and manual discounts in a single trace', async () => {
    const spRow = storeProduct({ priceCost: 40, priceList: 100 });
    mockSingleLineStoreProduct(spRow);
    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'offer-1',
        discountType: DiscountType.PERCENTAGE,
        value: 10,
      }),
    ]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-1']),
    );

    const result = await service.calculatePrice({
      storeProductID: 'sp-1',
      quantity: 2,
      userID: 'user-1',
      manualDiscount: 5,
    });

    expect(userDiscountValidator.validate).toHaveBeenCalledWith(
      {
        userID: 'user-1',
        manualDiscount: 5,
        storeProduct: spRow,
        baseUnitPrice: 100,
        currentUnitPrice: 90,
        quantity: 2,
      },
      manager,
    );
    expect(result.finalPrice).toBe(171);
    expect(result.discountsApplied).toHaveLength(2);
    expect(result.pricingContext.storeID).toBe('store-1');
  });

  it('keeps manual discount as ignored when automatic offer is exclusive', async () => {
    mockSingleLineStoreProduct(
      storeProduct({
        storeProductID: 'sp-2',
        priceCost: 40,
        priceList: 100,
      }),
    );
    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'offer-2',
        discountType: DiscountType.FIXED_PRICE,
        scope: DiscountScope.TOTAL,
        value: 70,
        exclusive: true,
      }),
    ]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-2']),
    );

    const result = await service.calculatePrice({
      storeProductID: 'sp-2',
      quantity: 1,
      userID: 'user-2',
      manualDiscount: 5,
      baseUnitPrice: 100,
      priceCost: 40,
    });

    expect(userDiscountValidator.validate).not.toHaveBeenCalled();
    expect(result.finalPrice).toBe(70);
    expect(result.discountsApplied).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'AUTO', applied: true }),
        expect.objectContaining({
          source: 'MANUAL',
          applied: false,
          reasonIgnored: 'exclusive_offer',
        }),
      ]),
    );
  });

  it('falls back to the central store price when the local store price is empty', async () => {
    const franchise = storeProduct({
      storeProductID: 'sp-3',
      priceCost: 0,
      priceList: 0,
      variation: {
        variationID: 'variation-3',
        sku: 'SKU-3',
        product: {
          productID: 'product-3',
          name: 'Producto C',
        },
      } as StoreProduct['variation'],
    });
    const central = storeProduct({
      storeProductID: 'sp-central',
      store: {
        storeID: 'central-store',
        isCentralStore: true,
        type: StoreType.CENTRAL,
      } as StoreProduct['store'],
      variation: {
        variationID: 'variation-3',
        product: {
          productID: 'product-3',
          name: 'Producto C',
        },
      } as StoreProduct['variation'],
      priceCost: 50,
      priceList: 120,
    });
    manager.findOne.mockResolvedValue(franchise);
    manager.find.mockImplementation((_entity: unknown, options?: unknown) => {
      const where = (
        options as { where?: { store?: { isCentralStore?: boolean } } }
      )?.where;
      return Promise.resolve(
        where?.store?.isCentralStore ? [central] : [franchise],
      );
    });
    offerService.getApplicableOffers.mockResolvedValue([]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(new Set());

    const result = await service.calculatePrice({
      storeProductID: 'sp-3',
      quantity: 1,
    });

    expect(result.basePrice).toBe(120);
    expect(result.finalPrice).toBe(120);
    expect(marginValidator.validate).toHaveBeenCalledWith(50, 120);

    const { variation, ...storeProductWithoutVariation } = franchise;
    offerService.getApplicableOffersForItems.mockResolvedValue(new Map());
    const catalog = await service.calculatePricesForProductList(
      manager as never,
      [
        {
          storeProduct: storeProductWithoutVariation as StoreProduct,
          variation,
          product: variation.product,
        },
      ],
    );
    expect(catalog.get(franchise.storeProductID)?.result).toMatchObject({
      basePrice: 120,
      finalPrice: 120,
      pricingContext: { variationID: variation.variationID },
    });
  });

  it('calculates product-list prices in batch while evaluating each StoreProduct alone', async () => {
    const sp1 = storeProduct({
      storeProductID: 'sp-list-1',
      priceCost: 100,
      priceList: 1000,
      variation: {
        variationID: 'variation-list-1',
        sku: 'SKU-LIST-1',
      } as StoreProduct['variation'],
    });
    const sp2 = storeProduct({
      storeProductID: 'sp-list-2',
      priceCost: 50,
      priceList: 500,
      variation: {
        variationID: 'variation-list-2',
        sku: 'SKU-LIST-2',
      } as StoreProduct['variation'],
    });
    const percentageOffer = offer({
      offerID: 'list-offer',
      discountType: DiscountType.PERCENTAGE,
      value: 10,
    });
    offerService.getApplicableOffersForItems.mockResolvedValue(
      new Map([
        ['sp-list-1', [percentageOffer]],
        ['sp-list-2', []],
      ]),
    );

    const result = await service.calculatePricesForProductList(
      manager as never,
      [
        {
          storeProduct: sp1,
          variation: sp1.variation,
          product: {
            productID: 'product-list-1',
            name: 'Producto lista 1',
            brand: 'Marca lista',
            category: { categoryID: 'category-1' },
          } as Product,
        },
        {
          storeProduct: sp2,
          variation: sp2.variation,
          product: {
            productID: 'product-list-2',
            name: 'Producto lista 2',
            category: { categoryID: 'category-2' },
          } as Product,
        },
      ],
    );

    expect(offerService.getApplicableOffersForItems).toHaveBeenCalledTimes(1);
    const offerContexts = offerService.getApplicableOffersForItems.mock
      .calls[0][1] as Array<{ items: Array<{ storeProductID: string }> }>;
    expect(
      offerContexts.map((context) =>
        context.items.map((item) => item.storeProductID),
      ),
    ).toEqual([['sp-list-1'], ['sp-list-2']]);
    expect(result.get('sp-list-1')?.result?.finalPrice).toBe(900);
    expect(result.get('sp-list-1')?.result?.discountApplied).toBe(true);
    expect(result.get('sp-list-2')?.result?.finalPrice).toBe(500);
    expect(result.get('sp-list-2')?.result?.discountApplied).toBe(false);
  });

  it.each([
    [1005, 10, 904],
    [42989, 70, 12897],
    [1001, 10, 901],
    [1005, 12.5, 879],
  ])(
    'uses the same whole-CLP price in catalog, cart and single pricing (%s at %s%%)',
    async (priceList, percentage, expected) => {
      const sp = storeProduct({ priceList });
      mockSingleLineStoreProduct(sp);
      const promo = offer({ value: percentage });
      offerService.getApplicableOffers.mockResolvedValue([promo]);
      offerService.getApplicableStoreProductIDs.mockResolvedValue(
        new Set([sp.storeProductID]),
      );
      offerService.getApplicableOffersForItems.mockResolvedValue(
        new Map([[sp.storeProductID, [promo]]]),
      );

      const catalog = await service.calculatePricesForProductList(
        manager as never,
        [
          {
            storeProduct: sp,
            variation: sp.variation,
            product: sp.variation.product,
          },
        ],
      );
      const single = await service.calculatePrice({
        storeProductID: sp.storeProductID,
      });
      const cart = await service.calculateCart({
        storeID: 'store-1',
        items: [{ storeProductID: sp.storeProductID, quantity: 1 }],
      });

      expect(catalog.get(sp.storeProductID)?.result).toEqual({
        ...single,
        pricingContext: {
          ...single.pricingContext,
          pricingDate: expect.any(String),
        },
      });
      expect(single.finalPrice).toBe(expected);
      expect(cart.totals.total).toBe(expected);
      expect(cart.items[0].finalUnitPrice).toBe(expected);
      expect(single.discountDetails?.value).toBe(percentage);
      expect(single.breakdown.at(-1)?.newPrice).toBe(expected);
      expect(single.discountsApplied.at(-1)?.resultingPrice).toBe(expected);
      for (const entry of single.breakdown) {
        expect(Number.isInteger(entry.previousPrice)).toBe(true);
        expect(Number.isInteger(entry.newPrice)).toBe(true);
        expect(entry.delta).toBe(entry.newPrice - entry.previousPrice);
      }
    },
  );

  it('normalizes legacy base prices and costs before pricing in whole CLP', async () => {
    const sp = storeProduct({ priceList: 1005.5, priceCost: 100.6 });
    mockSingleLineStoreProduct(sp);
    offerService.getApplicableOffers.mockResolvedValue([offer({ value: 10 })]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-1']),
    );
    const cart = await service.calculateCart({
      storeID: 'store-1',
      items: [{ storeProductID: 'sp-1', quantity: 1 }],
    });

    expect(cart.items[0]).toMatchObject({
      baseUnitPrice: 1005,
      unitCost: 101,
      basePrice: 1005,
      finalUnitPrice: 904,
      lineTotal: 904,
    });
    expect(cart.totals).toEqual({ subtotal: 1005, discount: 101, total: 904 });
    expect(cart.items[0].breakdown[0].details?.unitPrice).toBe(1005);
  });

  it.each([
    [DiscountType.FIXED_AMOUNT, 10.5, 995],
    [DiscountType.FIXED_PRICE, 904.5, 904],
  ])(
    'uses whole-CLP monetary offer values for %s',
    async (discountType, value, expected) => {
      mockSingleLineStoreProduct(storeProduct({ priceList: 1005 }));
      offerService.getApplicableOffers.mockResolvedValue([
        offer({ discountType, value }),
      ]);
      offerService.getApplicableStoreProductIDs.mockResolvedValue(
        new Set(['sp-1']),
      );
      const result = await service.calculatePrice({ storeProductID: 'sp-1' });

      expect(result.finalPrice).toBe(expected);
      expect(Number.isInteger(result.discountDetails?.value)).toBe(true);
      expect(Number.isInteger(result.breakdown.at(-1)?.details?.value)).toBe(
        true,
      );
    },
  );

  it.each([
    [1000, 3, DiscountType.BUY_X_GET_Y, 2000],
    [1001, 2, DiscountType.SECOND_UNIT_PERCENTAGE, 1301],
  ])(
    'preserves the charged total through sale and full return (%s x %s, %s)',
    async (priceList, quantity, discountType, expected) => {
      mockSingleLineStoreProduct(storeProduct({ priceList }));
      offerService.getApplicableOffers.mockResolvedValue([
        offer({ discountType, value: 70, buyQuantity: 3, payQuantity: 2 }),
      ]);
      offerService.getApplicableStoreProductIDs.mockResolvedValue(
        new Set(['sp-1']),
      );
      const items = [{ storeProductID: 'sp-1', quantity }];
      const cart = await service.calculateCart({ storeID: 'store-1', items });
      const prepared = buildPreparedSale(
        {
          saleType: SaleType.NOTA_VENTA,
          fmaPago: SaleFmaPago.CONTADO,
          items,
        },
        cart,
      );
      const original = Object.assign(new Sale(), prepared, {
        storeID: 'store-1',
        items: prepared.items.map((item) =>
          Object.assign(new SaleItem(), item, { saleItemID: 'sale-item-1' }),
        ),
      });
      const refund = validateReturnRequest({
        sale: original,
        storeID: original.storeID,
        returnType: ReturnType.TOTAL,
        items: [{ saleItemID: 'sale-item-1', quantity }],
        activeReturns: [],
      });

      expect(cart.totals.total).toBe(expected);
      expect(prepared.total).toBe(expected);
      expect(refund.total).toBe(expected);
      expect(Number.isInteger(prepared.items[0].unitPrice)).toBe(true);
      expect(Number.isInteger(refund.items[0].unitPrice)).toBe(true);
    },
  );

  it('validates margin against the rounded amount actually charged', async () => {
    mockSingleLineStoreProduct(
      storeProduct({ priceList: 124, priceCost: 101 }),
    );
    offerService.getApplicableOffers.mockResolvedValue([
      offer({ value: 10.3 }),
    ]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-1']),
    );

    // 124 al 10.3% queda en 111.23, pero caja cobra 111: bajo 101 * 1.1.
    await expect(
      service.calculatePrice({ storeProductID: 'sp-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('calculates cart totals applying offers by priority with rounding', async () => {
    const sp1 = storeProduct({
      storeProductID: 'sp-1',
      priceCost: 100,
      priceList: 1000,
    });
    const sp2 = storeProduct({
      storeProductID: 'sp-2',
      priceCost: 100,
      priceList: 500,
      variation: {
        variationID: 'variation-2',
        sku: 'SKU-2',
        product: {
          productID: 'product-2',
          name: 'Producto B',
        },
      } as StoreProduct['variation'],
    });
    manager.findOne.mockResolvedValue(sp1);
    manager.find.mockResolvedValue([sp1, sp2]);
    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'pct-offer',
        discountType: DiscountType.PERCENTAGE,
        value: 10,
        priority: 1,
      }),
      offer({
        offerID: 'amount-offer',
        discountType: DiscountType.FIXED_AMOUNT,
        scope: DiscountScope.TOTAL,
        value: 100,
        priority: 2,
      }),
    ]);
    offerService.getApplicableStoreProductIDs.mockImplementation(
      async (currentOffer: SpecialOffer) =>
        new Set(
          currentOffer.offerID === 'amount-offer'
            ? ['sp-1', 'sp-2']
            : ['sp-1', 'sp-2'],
        ),
    );

    const result = await service.calculateCart({
      storeID: 'store-1',
      items: [
        { storeProductID: 'sp-1', quantity: 2 },
        { storeProductID: 'sp-2', quantity: 1 },
      ],
    });

    expect(result.totals.subtotal).toBe(2500);
    expect(result.totals.discount).toBe(450);
    expect(result.totals.total).toBe(2050);
    expect(result.items[0].lineTotal).toBe(1700);
    expect(result.items[1].lineTotal).toBe(350);
  });

  it.each([false, true])(
    'keeps 50%% on selected products and applies an exclusive 25%% to the rest (specific exclusive: %s)',
    async (specificExclusive) => {
      const sp1 = storeProduct({ storeProductID: 'sp-1', priceList: 88900 });
      const sp2 = storeProduct({ storeProductID: 'sp-2', priceList: 10000 });
      manager.find.mockResolvedValue([sp1, sp2]);
      const general = offer({
        offerID: 'general', value: 25, exclusive: true,
        startDate: new Date('2026-12-23'),
      });
      const specific = offer({
        offerID: 'specific', value: 50, targetScope: OfferTargetScope.BRAND,
        brand: 'MarcaX', exclusive: specificExclusive,
      });
      const offers = [general, specific].sort(sortOffers);
      expect(offers[0].offerID).toBe('specific');
      offerService.getApplicableOffers.mockResolvedValue(offers);
      offerService.getApplicableStoreProductIDs.mockImplementation(
        async (current: SpecialOffer) => new Set(current.offerID === 'specific' ? ['sp-1'] : ['sp-1', 'sp-2']),
      );
      const result = await service.calculateCart({
        storeID: 'store-1',
        items: [{ storeProductID: 'sp-1', quantity: 1 }, { storeProductID: 'sp-2', quantity: 1 }],
      });
      expect(result.items.map((item) => item.lineTotal)).toEqual([44450, 7500]);
      expect(result.items.map((item) => item.discountsApplied.map((discount) => discount.offerID)))
        .toEqual([['specific'], ['general']]);

      offerService.getApplicableOffersForItems.mockResolvedValue(
        new Map([['sp-1', offers], ['sp-2', [general]]]),
      );
      const catalog = await service.calculatePricesForProductList(manager as never,
        [sp1, sp2].map((sp) => ({ storeProduct: sp, variation: sp.variation, product: sp.variation.product })),
      );
      expect(catalog.get('sp-1')?.result?.finalPrice).toBe(44450);
      expect(catalog.get('sp-2')?.result?.finalPrice).toBe(7500);
      expect(catalog.get('sp-1')?.promotions?.map((promo) => promo.offerID)).toEqual(['specific']);
      expect(catalog.get('sp-2')?.promotions?.map((promo) => promo.offerID)).toEqual(['general']);
    },
  );

  it.each([
    [1, 900],
    [2, 1200],
  ])(
    'applies second-unit exclusivity only when a pair of %s units exists',
    async (quantity, expected) => {
      mockSingleLineStoreProduct(storeProduct());
      offerService.getApplicableOffers.mockResolvedValue([
        offer({
          discountType: DiscountType.SECOND_UNIT_PERCENTAGE,
          value: 80,
          exclusive: true,
        }),
        offer({ offerID: 'later-offer', value: 10 }),
      ]);
      offerService.getApplicableStoreProductIDs.mockResolvedValue(
        new Set(['sp-1']),
      );
      const result = await service.calculateCart({
        storeID: 'store-1',
        items: [{ storeProductID: 'sp-1', quantity }],
      });
      expect(result.totals.total).toBe(expected);
      expect(result.items[0].discountsApplied[0].discountType).toBe(
        quantity === 1
          ? DiscountType.PERCENTAGE
          : DiscountType.SECOND_UNIT_PERCENTAGE,
      );
    },
  );

  it.each([
    [86990, 42989, 99887, 12897],
    [19989, 19989, 25986, 5997],
    // 1005 al 70% en segunda unidad queda en 301.5: con la regla de caja
    // (de 5 hacia abajo) queda en 301, no en 302.
    [2000, 1005, 2301, 301],
  ])(
    'rounds second-unit percentage lines to whole CLP so cart and sale totals agree (prices %s + %s -> total %s)',
    async (firstPrice, secondPrice, expectedTotal, expectedSecondLine) => {
      const sp1 = storeProduct({
        storeProductID: 'sp-1',
        priceCost: 100,
        priceList: firstPrice,
      });
      const sp2 = storeProduct({
        storeProductID: 'sp-2',
        priceCost: 100,
        priceList: secondPrice,
        variation: {
          variationID: 'variation-2',
          sku: 'SKU-2',
          product: {
            productID: 'product-2',
            name: 'Producto B',
          },
        } as StoreProduct['variation'],
      });
      manager.findOne.mockResolvedValue(sp1);
      manager.find.mockResolvedValue([sp1, sp2]);
      offerService.getApplicableOffers.mockResolvedValue([
        offer({
          offerID: 'second-unit-70',
          discountType: DiscountType.SECOND_UNIT_PERCENTAGE,
          value: 70,
        }),
      ]);
      offerService.getApplicableStoreProductIDs.mockResolvedValue(
        new Set(['sp-1', 'sp-2']),
      );

      const result = await service.calculateCart({
        storeID: 'store-1',
        items: [
          { storeProductID: 'sp-1', quantity: 1 },
          { storeProductID: 'sp-2', quantity: 1 },
        ],
      });

      // Sin redondeo la segunda unidad quedaba en 12896.7 / 5996.7 y el
      // total del carrito (99886.7) no coincidía con el total redondeado
      // de la venta (99887), por lo que el pago se rechazaba por $0.3.
      // Con precios iguales la unidad con descuento puede ser cualquiera
      // de las dos líneas (desempate por ID), así que se comparan ordenadas.
      const lineTotals = result.items
        .map((item) => item.lineTotal)
        .sort((a, b) => a - b);
      expect(lineTotals).toEqual(
        [expectedSecondLine, firstPrice].sort((a, b) => a - b),
      );
      const discounted = result.items.find(
        (item) => item.lineTotal === expectedSecondLine,
      );
      expect(discounted?.finalUnitPrice).toBe(expectedSecondLine);
      expect(result.totals.total).toBe(expectedTotal);
      expect(result.items.reduce((acc, item) => acc + item.lineTotal, 0)).toBe(
        expectedTotal,
      );
      expect(Number.isInteger(result.totals.total)).toBe(true);
    },
  );

  it('preserves the single-unit catalog price and advertises the configured second-unit offer', async () => {
    const sp = storeProduct();
    const promo = offer({
      discountType: DiscountType.SECOND_UNIT_PERCENTAGE,
      value: 75,
      exclusive: true,
    });
    offerService.getApplicableOffersForItems.mockResolvedValue(
      new Map([['sp-1', [promo]]]),
    );
    const result = await service.calculatePricesForProductList(
      manager as never,
      [
        {
          storeProduct: sp,
          variation: sp.variation,
          product: sp.variation.product,
        },
      ],
    );
    expect(result.get('sp-1')?.result?.finalPrice).toBe(1000);
    expect(result.get('sp-1')?.result?.discountApplied).toBe(false);
    expect(result.get('sp-1')?.promotions?.[0].label).toBe(
      '75% de descuento en la segunda unidad de menor precio',
    );
  });

  it('ignores manual discounts when an exclusive second-unit offer applies', async () => {
    mockSingleLineStoreProduct(storeProduct());
    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        discountType: DiscountType.SECOND_UNIT_PERCENTAGE,
        value: 80,
        exclusive: true,
      }),
    ]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-1']),
    );
    const result = await service.calculateCart({
      storeID: 'store-1',
      items: [{ storeProductID: 'sp-1', quantity: 2 }],
      manualDiscount: 10,
    });
    expect(result.totals.total).toBe(1200);
    expect(result.items[0].discountsApplied[1]).toMatchObject({
      source: 'MANUAL',
      applied: false,
      reasonIgnored: 'exclusive_offer',
    });
    expect(userDiscountValidator.validate).not.toHaveBeenCalled();
  });

  it('applies 2x1 discount to the cheapest eligible unit', async () => {
    const sp1 = storeProduct({
      storeProductID: 'sp-1',
      priceCost: 0,
      priceList: 1000,
    });
    const sp2 = storeProduct({
      storeProductID: 'sp-2',
      priceCost: 0,
      priceList: 2000,
      variation: {
        variationID: 'variation-2',
        sku: 'SKU-2',
        product: {
          productID: 'product-2',
          name: 'Producto B',
        },
      } as StoreProduct['variation'],
    });
    manager.findOne.mockResolvedValue(sp1);
    manager.find.mockResolvedValue([sp1, sp2]);
    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'buy-offer',
        discountType: DiscountType.BUY_X_GET_Y,
        buyQuantity: 2,
        payQuantity: 1,
        priority: 0,
      }),
    ]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-1', 'sp-2']),
    );

    const result = await service.calculateCart({
      storeID: 'store-1',
      items: [
        { storeProductID: 'sp-1', quantity: 1 },
        { storeProductID: 'sp-2', quantity: 1 },
      ],
    });

    expect(result.totals.total).toBe(2000);
    expect(result.items[0].lineTotal).toBe(0);
    expect(result.items[1].lineTotal).toBe(2000);
  });

  it('applies 3x2 and 6x5 as one free unit per complete group', async () => {
    const sp = storeProduct({
      storeProductID: 'sp-1',
      priceCost: 0,
      priceList: 100,
    });
    manager.findOne.mockResolvedValue(sp);
    manager.find.mockResolvedValue([sp]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-1']),
    );

    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'three-for-two',
        discountType: DiscountType.BUY_X_GET_Y,
        buyQuantity: 3,
        payQuantity: 2,
      }),
    ]);
    const threeForTwo = await service.calculateCart({
      storeID: 'store-1',
      items: [{ storeProductID: 'sp-1', quantity: 3 }],
    });
    expect(threeForTwo.totals.total).toBe(200);

    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'six-for-five',
        discountType: DiscountType.BUY_X_GET_Y,
        buyQuantity: 6,
        payQuantity: 5,
      }),
    ]);
    const sixForFive = await service.calculateCart({
      storeID: 'store-1',
      items: [{ storeProductID: 'sp-1', quantity: 6 }],
    });
    expect(sixForFive.totals.total).toBe(500);
  });

  it('applies bundle discount once per complete set and frees the cheapest line', async () => {
    const spA = storeProduct({
      storeProductID: 'sp-a',
      priceCost: 0,
      priceList: 1000,
      variation: {
        variationID: 'variation-a',
        sku: 'SKU-A',
        product: {
          productID: 'product-a',
          name: 'Producto A',
        },
      } as StoreProduct['variation'],
    });
    const spB = storeProduct({
      storeProductID: 'sp-b',
      priceCost: 0,
      priceList: 2000,
      variation: {
        variationID: 'variation-b',
        sku: 'SKU-B',
        product: {
          productID: 'product-b',
          name: 'Producto B',
        },
      } as StoreProduct['variation'],
    });
    const spC = storeProduct({
      storeProductID: 'sp-c',
      priceCost: 0,
      priceList: 500,
      variation: {
        variationID: 'variation-c',
        sku: 'SKU-C',
        product: {
          productID: 'product-c',
          name: 'Producto C',
        },
      } as StoreProduct['variation'],
    });
    manager.findOne.mockResolvedValue(spA);
    manager.find.mockResolvedValue([spA, spB, spC]);
    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'bundle-offer',
        discountType: DiscountType.BUNDLE,
        bundleItems: [
          {
            storeProductID: 'sp-a',
            requiredQuantity: 1,
          } as SpecialOffer['bundleItems'][number],
          {
            storeProductID: 'sp-b',
            requiredQuantity: 1,
          } as SpecialOffer['bundleItems'][number],
        ],
      }),
    ]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-a', 'sp-b']),
    );

    const result = await service.calculateCart({
      storeID: 'store-1',
      items: [
        { storeProductID: 'sp-a', quantity: 1 },
        { storeProductID: 'sp-b', quantity: 1 },
        { storeProductID: 'sp-c', quantity: 1 },
      ],
    });

    expect(result.totals.subtotal).toBe(3500);
    expect(result.totals.discount).toBe(1000);
    expect(result.totals.total).toBe(2500);
    expect(result.items[0].lineTotal).toBe(0);
    expect(result.items[2].lineTotal).toBe(500);
  });

  it('rejects a BUNDLE that leaves a line below margin when allowBelowMargin is false', async () => {
    const spA = storeProduct({
      storeProductID: 'sp-a',
      priceCost: 100,
      priceList: 1000,
    });
    const spB = storeProduct({
      storeProductID: 'sp-b',
      priceCost: 100,
      priceList: 2000,
      variation: {
        variationID: 'variation-b',
        sku: 'SKU-B',
        product: {
          productID: 'product-b',
          name: 'Producto B',
        },
      } as StoreProduct['variation'],
    });
    manager.findOne.mockResolvedValue(spA);
    manager.find.mockResolvedValue([spA, spB]);
    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'bundle-offer',
        discountType: DiscountType.BUNDLE,
        allowBelowMargin: false,
        bundleItems: [
          {
            storeProductID: 'sp-a',
            requiredQuantity: 1,
          } as SpecialOffer['bundleItems'][number],
          {
            storeProductID: 'sp-b',
            requiredQuantity: 1,
          } as SpecialOffer['bundleItems'][number],
        ],
      }),
    ]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-a', 'sp-b']),
    );

    await expect(
      service.calculateCart({
        storeID: 'store-1',
        items: [
          { storeProductID: 'sp-a', quantity: 1 },
          { storeProductID: 'sp-b', quantity: 1 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(marginValidator.validate).toHaveBeenCalledWith(100, 0);
  });

  it('exempts the free BUNDLE line from margin validation when allowBelowMargin is true', async () => {
    const spA = storeProduct({
      storeProductID: 'sp-a',
      priceCost: 100,
      priceList: 1000,
    });
    const spB = storeProduct({
      storeProductID: 'sp-b',
      priceCost: 100,
      priceList: 2000,
      variation: {
        variationID: 'variation-b',
        sku: 'SKU-B',
        product: {
          productID: 'product-b',
          name: 'Producto B',
        },
      } as StoreProduct['variation'],
    });
    manager.findOne.mockResolvedValue(spA);
    manager.find.mockResolvedValue([spA, spB]);
    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'bundle-offer',
        discountType: DiscountType.BUNDLE,
        allowBelowMargin: true,
        bundleItems: [
          {
            storeProductID: 'sp-a',
            requiredQuantity: 1,
          } as SpecialOffer['bundleItems'][number],
          {
            storeProductID: 'sp-b',
            requiredQuantity: 1,
          } as SpecialOffer['bundleItems'][number],
        ],
      }),
    ]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-a', 'sp-b']),
    );

    const result = await service.calculateCart({
      storeID: 'store-1',
      items: [
        { storeProductID: 'sp-a', quantity: 1 },
        { storeProductID: 'sp-b', quantity: 1 },
      ],
    });

    expect(result.totals.total).toBe(2000);
    expect(result.items[0].lineTotal).toBe(0);
    expect(result.items[0].discountsApplied[0]).toMatchObject({
      offerID: 'bundle-offer',
      marginExempt: true,
    });
    expect(marginValidator.validate).toHaveBeenCalledWith(100, 2000);
    expect(marginValidator.validate).not.toHaveBeenCalledWith(100, 0);
  });

  it('does not apply legacy BUNDLE offers with only productID until re-edited', async () => {
    const spA = storeProduct({
      storeProductID: 'sp-a',
      priceCost: 100,
      priceList: 1000,
    });
    const spB = storeProduct({
      storeProductID: 'sp-b',
      priceCost: 100,
      priceList: 2000,
      variation: {
        variationID: 'variation-b',
        sku: 'SKU-B',
        product: {
          productID: 'product-b',
          name: 'Producto B',
        },
      } as StoreProduct['variation'],
    });
    manager.findOne.mockResolvedValue(spA);
    manager.find.mockResolvedValue([spA, spB]);
    offerService.getApplicableOffers.mockResolvedValue([
      offer({
        offerID: 'legacy-bundle',
        discountType: DiscountType.BUNDLE,
        bundleItems: [
          {
            productID: 'product-a',
            requiredQuantity: 1,
          } as SpecialOffer['bundleItems'][number],
          {
            productID: 'product-b',
            requiredQuantity: 1,
          } as SpecialOffer['bundleItems'][number],
        ],
      }),
    ]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(new Set());

    const result = await service.calculateCart({
      storeID: 'store-1',
      items: [
        { storeProductID: 'sp-a', quantity: 1 },
        { storeProductID: 'sp-b', quantity: 1 },
      ],
    });

    expect(result.totals.total).toBe(3000);
    expect(result.items[0].discountsApplied).toHaveLength(0);
  });

  it('lists price history with product and store context', async () => {
    const getMany = jest.fn().mockResolvedValue([
      {
        historyID: 'history-1',
        storeProduct: {
          storeProductID: 'sp-1',
          store: { storeID: 'store-1' },
          variation: {
            variationID: 'variation-1',
            product: { productID: 'product-1' },
          },
        },
      },
    ]);
    const queryBuilder = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany,
    };
    priceHistoryRepository.createQueryBuilder.mockReturnValue(queryBuilder);

    const result = await service.getPriceHistoryList({
      storeID: 'store-1',
      variationID: 'variation-1',
    });

    expect(priceHistoryRepository.createQueryBuilder).toHaveBeenCalledWith(
      'history',
    );
    expect(result).toHaveLength(1);
    expect(result[0].storeProduct.variation.product.productID).toBe(
      'product-1',
    );
  });
  it('reuses the sale transaction for pricing, offers, categories and manual discount validation', async () => {
    mockSingleLineStoreProduct(storeProduct());
    offerService.getApplicableOffers.mockResolvedValue([offer({ value: 10 })]);
    offerService.getApplicableStoreProductIDs.mockResolvedValue(
      new Set(['sp-1']),
    );
    dataSource.transaction.mockImplementation(() => {
      throw new Error('Nested pricing connection');
    });
    const result = await service.calculateCart(
      {
        storeID: 'store-1',
        items: [{ storeProductID: 'sp-1', quantity: 1 }],
        userID: 'user-1',
        manualDiscount: 5,
      },
      manager as never,
    );
    expect(result.items).toHaveLength(1);
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(offerService.getApplicableOffers).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Date),
      manager,
    );
    expect(offerService.getApplicableStoreProductIDs).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      manager,
    );
    expect(userDiscountValidator.validate).toHaveBeenCalledWith(
      expect.anything(),
      manager,
    );
  });
});
