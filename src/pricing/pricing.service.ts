import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { PriceHistory, PriceType } from './entities/price-history.entity';
import { UpdatePriceDto } from './dto/update-price.dto';
import { availablePromotions, type OfferPromotion } from './offer-presentation';
import { StoreProduct } from '../relations/storeproduct/entities/storeproduct.entity';
import { Product } from '../products/entities/product.entity';
import { ProductVariation } from '../products/entities/product-variation.entity';
import {
  DiscountType,
  OfferSalesChannel,
} from './entities/special-offer.entity';
import {
  BreakdownEntry,
  CalculateCartInput,
  CalculateCartResult,
  CartItemInput,
  CartPricingItem,
  PricingInput,
  PricingResult,
} from './dto/pricing.dto';
import { OfferCartContext, OfferCartItem, OfferService } from './offer.service';
import { MarginValidator } from './validators/margin.validator';
import { UserDiscountValidator } from './validators/user-discount.validator';
import { PricingListQueryDto } from './dto/pricing-list.query.dto';
import { TenantContextService } from '../multitenant/tenant-context.service';
import { TransactionRunnerService } from '../common/services/transaction-runner.service';
import { roundClpCash } from '../common/utils/money.util';
import {
  applyBundle,
  applyBuyXGetY,
  applyManualDiscount,
  applySecondUnitPercentage,
  applyStandardOffer,
  MutableCartLine,
  recordManualIgnored,
} from './discount-engine';
import {
  findCentralStoreProductsForVariations,
  findPriceHistoryList,
  findStoreProductByIdWithStore,
  findStoreProductOrCreate,
  findStoreProductsByStoreAndIDs,
  recordPriceChange,
} from './pricing-repository.helpers';

export type ProductListPricingTarget = {
  storeProduct: StoreProduct;
  variation: ProductVariation;
  product: Product;
};

export type ProductListPricingOutcome = {
  promotions?: OfferPromotion[];
  result?: PricingResult;
  error?: string;
};

@Injectable()
export class PricingService {
  constructor(
    @InjectRepository(PriceHistory)
    private readonly priceHistoryRepository: Repository<PriceHistory>,
    private readonly dataSource: DataSource,
    private readonly offerService: OfferService,
    private readonly marginValidator: MarginValidator,
    private readonly userDiscountValidator: UserDiscountValidator,
    @Optional() private readonly tenantContext?: TenantContextService,
    @Optional() private readonly transactionRunner?: TransactionRunnerService,
  ) {}

  private runInTransaction<T>(
    callback: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (this.transactionRunner) {
      return this.transactionRunner.run(callback);
    }

    return this.tenantContext
      ? this.tenantContext.transaction(callback)
      : this.dataSource.transaction(callback);
  }

  async updatePrice(updatePriceDto: UpdatePriceDto): Promise<PriceHistory> {
    const { storeID, variationID, priceType, newPrice, reason, changedBy } =
      updatePriceDto;

    return this.runInTransaction(async (manager) => {
      const storeProduct = await findStoreProductOrCreate(
        manager,
        storeID,
        variationID,
      );

      const oldPrice =
        priceType === PriceType.COST
          ? storeProduct.priceCost
          : (storeProduct.priceList ?? 0);

      return this.applyPriceChange(manager, storeProduct, {
        priceType,
        oldPrice,
        newPrice,
        reason,
        changedBy,
      });
    });
  }

  /**
   * Registra el cambio de precio en PriceHistory y actualiza el StoreProduct
   * usando el EntityManager de la transacción del llamador.
   */
  async applyPriceChange(
    manager: EntityManager,
    storeProduct: StoreProduct,
    changes: {
      priceType: PriceType;
      oldPrice: number;
      newPrice: number;
      reason?: string;
      changedBy?: string;
    },
  ): Promise<PriceHistory> {
    return recordPriceChange(manager, storeProduct, changes);
  }

  async getPriceHistory(storeID: string, variationID: string) {
    return this.getPriceHistoryList({ storeID, variationID });
  }

  async getPriceHistoryList(
    filters: PricingListQueryDto = {},
  ): Promise<PriceHistory[]> {
    return findPriceHistoryList(this.priceHistoryRepository, filters);
  }

  async calculateCart(
    input: CalculateCartInput,
    manager?: EntityManager,
  ): Promise<CalculateCartResult> {
    const pricingDate = this.parsePricingDate(input.pricingDate ?? new Date());
    this.validateManualDiscount(input.manualDiscount);
    if (!input.items.length) {
      return {
        items: [],
        totals: { subtotal: 0, discount: 0, total: 0 },
        pricingContext: { pricingDate: pricingDate.toISOString() },
      };
    }

    const groupedItems = this.groupCartItems(input.items);
    const storeProductIDs = Array.from(groupedItems.keys());

    const calculate = async (
      manager: EntityManager,
    ): Promise<CalculateCartResult> => {
      let storeID = input.storeID;
      if (!storeID) {
        if (storeProductIDs.length !== 1) {
          throw new BadRequestException(
            'storeID es requerido cuando hay más de un ítem',
          );
        }
        const single = await findStoreProductByIdWithStore(
          manager,
          storeProductIDs[0],
        );
        if (!single) {
          throw new NotFoundException('Producto de tienda no encontrado');
        }
        storeID = single.store.storeID;
      }

      const storeProducts = await findStoreProductsByStoreAndIDs(
        manager,
        storeID,
        storeProductIDs,
      );
      if (storeProducts.length !== storeProductIDs.length) {
        throw new NotFoundException(
          'Uno o más productos no pertenecen a la tienda',
        );
      }

      const lines = await this.buildLines(manager, storeProducts, groupedItems);
      const cartContext: OfferCartContext = {
        storeID,
        pricingDate,
        salesChannel:
          this.tenantContext?.get?.(false)?.salesChannel === 'ONLINE'
            ? OfferSalesChannel.ONLINE
            : OfferSalesChannel.PHYSICAL,
        items: lines.map((line) => this.toOfferCartItem(line)),
      };

      const offers = await this.offerService.getApplicableOffers(
        cartContext,
        pricingDate,
        manager,
      );
      let exclusiveApplied = false;

      for (const offer of offers) {
        const applicableIDs =
          await this.offerService.getApplicableStoreProductIDs(
            offer,
            cartContext,
            manager,
          );
        const applicableLines = lines.filter((line) =>
          applicableIDs.has(line.storeProductID),
        );
        if (!applicableLines.length) continue;

        if (offer.discountType === DiscountType.SECOND_UNIT_PERCENTAGE) {
          if (!applySecondUnitPercentage(applicableLines, offer)) continue;
        } else if (offer.discountType === DiscountType.BUY_X_GET_Y) {
          applyBuyXGetY(applicableLines, offer);
        } else if (offer.discountType === DiscountType.BUNDLE) {
          applyBundle(applicableLines, offer);
        } else {
          for (const line of applicableLines) {
            applyStandardOffer(line, offer);
          }
        }

        if (offer.exclusive) {
          exclusiveApplied = true;
          break;
        }
      }

      if (input.manualDiscount !== undefined && input.manualDiscount !== null) {
        if (exclusiveApplied) {
          for (const line of lines) {
            recordManualIgnored(line, input.manualDiscount);
          }
        } else {
          for (const line of lines) {
            await this.userDiscountValidator.validate(
              {
                userID: input.userID ?? null,
                manualDiscount: input.manualDiscount,
                storeProduct: line.storeProduct,
                baseUnitPrice: line.baseUnitPrice,
                currentUnitPrice: line.currentTotal / line.quantity,
                quantity: line.quantity,
              },
              manager,
            );
            applyManualDiscount(line, input.manualDiscount);
          }
        }
      }

      for (const line of lines) {
        if (line.marginExempt) continue;
        this.marginValidator.validate(
          line.unitCost,
          roundClpCash(line.currentTotal) / line.quantity,
        );
      }

      const items = lines.map((line) => this.toCartPricingItem(line));
      const subtotal = items.reduce((acc, item) => acc + item.basePrice, 0);
      const total = items.reduce((acc, item) => acc + item.lineTotal, 0);
      const discount = Math.max(subtotal - total, 0);
      const firstStore = lines[0]?.storeProduct.store;

      return {
        items,
        totals: { subtotal, discount, total },
        pricingContext: {
          pricingDate: pricingDate.toISOString(),
          storeID,
          storeType: firstStore?.type,
        },
      };
    };
    return manager ? calculate(manager) : this.runInTransaction(calculate);
  }

  async calculatePrice(input: PricingInput): Promise<PricingResult> {
    const quantity = input.quantity ?? 1;
    if (!quantity || quantity <= 0) {
      throw new BadRequestException('Quantity must be greater than zero');
    }
    this.validateManualDiscount(input.manualDiscount);
    const pricingDate = this.parsePricingDate(input.pricingDate ?? new Date());

    const cart = await this.calculateCart({
      storeID: '',
      items: [
        {
          storeProductID: input.storeProductID,
          quantity,
          baseUnitPrice: input.baseUnitPrice,
          priceCost: input.priceCost,
        },
      ],
      userID: input.userID,
      manualDiscount: input.manualDiscount,
      pricingDate,
    });
    const item = cart.items[0];
    if (!item) {
      throw new NotFoundException('Producto de tienda no encontrado');
    }

    const automatic = item.discountsApplied.find(
      (discount) => discount.source === 'AUTO' && discount.applied,
    );

    return {
      basePrice: item.basePrice,
      finalPrice: item.lineTotal,
      breakdown: item.breakdown,
      discountApplied: item.discountsApplied.some(
        (discount) => discount.applied,
      ),
      discountsApplied: item.discountsApplied,
      discountDetails: automatic ?? null,
      pricingContext: {
        pricingDate: pricingDate.toISOString(),
        storeID: cart.pricingContext.storeID,
        productID: item.productID,
        variationID: item.variationID,
        storeType: cart.pricingContext.storeType,
      },
    };
  }

  /**
   * Calcula precios aislados para StoreProducts cargados por GET /products.
   * Reutiliza una carga de ofertas por tienda y conserva la semántica de
   * calculatePrice: cada StoreProduct se evalúa como una línea individual.
   */
  async calculatePricesForProductList(
    manager: EntityManager,
    targets: ProductListPricingTarget[],
  ): Promise<Map<string, ProductListPricingOutcome>> {
    const outcomes = new Map<string, ProductListPricingOutcome>();
    if (targets.length === 0) return outcomes;

    const pricingDate = new Date();
    // Inventory loads the variation and product through their parent relations.
    // The inverse StoreProduct.variation relation is not necessarily hydrated.
    const targetsByStoreProductID = new Map(
      targets.map((target) => [target.storeProduct.storeProductID, target]),
    );
    const storeProducts = targets.map((target) => target.storeProduct);
    const groupedItems = this.groupCartItems(
      storeProducts.map((storeProduct) => ({
        storeProductID: storeProduct.storeProductID,
        quantity: 1,
      })),
    );
    const lines = await this.buildLines(
      manager,
      storeProducts,
      groupedItems,
      targetsByStoreProductID,
    );

    const offerContexts: OfferCartContext[] = [];
    for (const line of lines) {
      if (!line.storeID) {
        outcomes.set(line.storeProductID, {
          error: 'Producto de tienda sin tienda asociada',
        });
        continue;
      }
      offerContexts.push({
        storeID: line.storeID,
        pricingDate,
        salesChannel:
          this.tenantContext?.get?.(false)?.salesChannel === 'ONLINE'
            ? OfferSalesChannel.ONLINE
            : OfferSalesChannel.PHYSICAL,
        items: [this.toOfferCartItem(line)],
      });
    }

    const offersByStoreProductID =
      await this.offerService.getApplicableOffersForItems(
        manager,
        offerContexts,
      );

    for (const line of lines) {
      if (!line.storeID) continue;
      try {
        const offers = offersByStoreProductID.get(line.storeProductID) ?? [];
        for (const offer of offers) {
          if (offer.discountType === DiscountType.SECOND_UNIT_PERCENTAGE) {
            if (!applySecondUnitPercentage([line], offer)) continue;
          } else if (offer.discountType === DiscountType.BUY_X_GET_Y) {
            applyBuyXGetY([line], offer);
          } else if (offer.discountType === DiscountType.BUNDLE) {
            applyBundle([line], offer);
          } else {
            applyStandardOffer(line, offer);
          }

          if (offer.exclusive) break;
        }

        if (!line.marginExempt) {
          this.marginValidator.validate(
            line.unitCost,
            roundClpCash(line.currentTotal) / line.quantity,
          );
        }

        const item = this.toCartPricingItem(line);
        const automatic = item.discountsApplied.find(
          (discount) => discount.source === 'AUTO' && discount.applied,
        );
        outcomes.set(line.storeProductID, {
          promotions: availablePromotions(offers),
          result: {
            basePrice: item.basePrice,
            finalPrice: item.lineTotal,
            breakdown: item.breakdown,
            discountApplied: item.discountsApplied.some(
              (discount) => discount.applied,
            ),
            discountsApplied: item.discountsApplied,
            discountDetails: automatic ?? null,
            pricingContext: {
              pricingDate: pricingDate.toISOString(),
              storeID: line.storeID,
              productID: line.productID,
              variationID: line.variationID,
              storeType: line.storeType,
            },
          },
        });
      } catch (error) {
        outcomes.set(line.storeProductID, {
          error:
            error instanceof Error ? error.message : 'Error calculando precio',
        });
      }
    }

    return outcomes;
  }

  private async buildLines(
    manager: EntityManager,
    storeProducts: StoreProduct[],
    groupedItems: Map<
      string,
      { quantity: number; baseUnitPrice?: number; priceCost?: number }
    >,
    targetsByStoreProductID?: ReadonlyMap<string, ProductListPricingTarget>,
  ): Promise<MutableCartLine[]> {
    const baseRows = storeProducts.map((storeProduct) => {
      const override = groupedItems.get(storeProduct.storeProductID);
      const target = targetsByStoreProductID?.get(storeProduct.storeProductID);
      const variation = target?.variation ?? storeProduct.variation;
      return {
        storeProduct,
        variation,
        product: target?.product ?? variation?.product,
        baseUnitPrice:
          override?.baseUnitPrice !== undefined
            ? override.baseUnitPrice
            : Number(storeProduct.priceList ?? 0),
        unitCost:
          override?.priceCost !== undefined
            ? override.priceCost
            : Number(storeProduct.priceCost ?? 0),
      };
    });

    const needsFallback = baseRows.filter(
      (row) => row.baseUnitPrice <= 0 || row.unitCost <= 0,
    );
    if (needsFallback.length) {
      const variationIDs = Array.from(
        new Set(
          needsFallback.map((row) => row.variation?.variationID),
        ).values(),
      ).filter((id): id is string => Boolean(id));
      if (variationIDs.length) {
        const centralRows = await findCentralStoreProductsForVariations(
          manager,
          variationIDs,
        );
        const centralByVariation = new Map(
          centralRows.map((row) => [row.variation?.variationID, row]),
        );
        for (const row of baseRows) {
          const central = centralByVariation.get(row.variation?.variationID);
          if (!central) continue;
          if (row.baseUnitPrice <= 0 && typeof central.priceList === 'number') {
            row.baseUnitPrice = central.priceList;
          }
          if (row.unitCost <= 0 && typeof central.priceCost === 'number') {
            row.unitCost = central.priceCost;
          }
        }
      }
    }

    return baseRows.map((row) => {
      const { storeProduct, variation, product } = row;
      const quantity =
        groupedItems.get(storeProduct.storeProductID)?.quantity ?? 0;
      const baseUnitPrice = roundClpCash(row.baseUnitPrice);
      const unitCost = roundClpCash(row.unitCost);
      const basePrice = baseUnitPrice * quantity;
      const breakdown: BreakdownEntry[] = [
        {
          step: 'basePrice',
          previousPrice: basePrice,
          newPrice: basePrice,
          delta: 0,
          scope: 'TOTAL',
          details: { unitPrice: baseUnitPrice, quantity },
        },
      ];
      return {
        storeProductID: storeProduct.storeProductID,
        storeID: storeProduct.store?.storeID,
        storeType: storeProduct.store?.type,
        variationID: variation?.variationID,
        productID: product?.productID,
        productName: product?.name ?? variation?.sku,
        sku: variation?.sku,
        categoryID: product?.category?.categoryID ?? product?.categoryID,
        brand: product?.brand ?? null,
        model: product?.name ?? null,
        quantity,
        baseUnitPrice,
        unitCost,
        basePrice,
        currentTotal: basePrice,
        discountsApplied: [],
        breakdown,
        marginExempt: false,
        storeProduct,
      };
    });
  }

  private toCartPricingItem(line: MutableCartLine): CartPricingItem {
    const lineTotal = roundClpCash(line.currentTotal);
    return {
      storeProductID: line.storeProductID,
      variationID: line.variationID,
      productID: line.productID,
      productName: line.productName,
      sku: line.sku,
      quantity: line.quantity,
      baseUnitPrice: line.baseUnitPrice,
      unitCost: line.unitCost,
      basePrice: line.basePrice,
      // El unitario es referencial: promociones como 3x2 pueden dejar un
      // residuo entero. Cobros y devoluciones deben usar lineTotal.
      finalUnitPrice: roundClpCash(lineTotal / line.quantity),
      lineTotal,
      discountsApplied: line.discountsApplied.map((discount) => ({
        ...discount,
        previousPrice: roundClpCash(discount.previousPrice),
        resultingPrice: roundClpCash(discount.resultingPrice),
      })),
      breakdown: line.breakdown.map((entry) => {
        const previousPrice = roundClpCash(entry.previousPrice);
        const newPrice = roundClpCash(entry.newPrice);
        return {
          ...entry,
          previousPrice,
          newPrice,
          delta: newPrice - previousPrice,
        };
      }),
    };
  }

  private toOfferCartItem(line: MutableCartLine): OfferCartItem {
    return {
      storeProductID: line.storeProductID,
      storeID: line.storeID,
      productID: line.productID,
      variationID: line.variationID,
      categoryID: line.categoryID,
      brand: line.brand,
      model: line.model,
      quantity: line.quantity,
      unitPrice: line.baseUnitPrice,
    };
  }

  private groupCartItems(
    items: CartItemInput[],
  ): Map<
    string,
    { quantity: number; baseUnitPrice?: number; priceCost?: number }
  > {
    const grouped = new Map<
      string,
      { quantity: number; baseUnitPrice?: number; priceCost?: number }
    >();
    for (const item of items) {
      if (!item.quantity || item.quantity <= 0) {
        throw new BadRequestException('Quantity must be greater than zero');
      }
      const current = grouped.get(item.storeProductID);
      grouped.set(item.storeProductID, {
        quantity: (current?.quantity ?? 0) + item.quantity,
        baseUnitPrice: item.baseUnitPrice ?? current?.baseUnitPrice,
        priceCost: item.priceCost ?? current?.priceCost,
      });
    }
    return grouped;
  }

  private parsePricingDate(value: string | Date): Date {
    const pricingDate =
      value instanceof Date ? value : value ? new Date(value) : new Date();
    if (Number.isNaN(pricingDate.getTime())) {
      throw new BadRequestException('pricingDate must be a valid date');
    }
    return pricingDate;
  }

  private validateManualDiscount(manualDiscount?: number) {
    if (
      manualDiscount !== undefined &&
      (typeof manualDiscount !== 'number' ||
        manualDiscount < 0 ||
        manualDiscount > 100)
    ) {
      throw new BadRequestException(
        'manualDiscount must be a number between 0 and 100',
      );
    }
  }
}
