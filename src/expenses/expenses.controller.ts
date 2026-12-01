import {
  Controller,
  Get,
  Query,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ExpensesService } from './expenses.service';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { ApiOperation, ApiResponse, ApiTags, ApiParam } from '@nestjs/swagger';
import { Expense } from './entities/expense.entity';
import { CustomMessage } from '../common/decorators/response-message';
import { ExpenseSummaryDto } from './dto/expense-summary.dto';
import { ExpenseSummaryQueryDto } from './dto/expense-summary-query.dto';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { GetAbility } from '../auth/decorators/get-ability.decorator';
import { TenantAbility } from '../auth/ability/ability.factory';
import {
  JwtPayload,
  MasterJwtPayload,
} from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Gestión de Gastos')
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Registrar un nuevo gasto',
    description:
      'Crea un registro de gasto asociado a una tienda, incluyendo monto, fecha y tipo de gasto.',
  })
  @ApiResponse({
    status: 201,
    description: 'El gasto ha sido creado exitosamente.',
    type: Expense,
  })
  @ApiResponse({ status: 400, description: 'Datos de entrada inválidos.' })
  create(@Body() createExpenseDto: CreateExpenseDto) {
    return this.expensesService.create(createExpenseDto);
  }

  @Get()
  @CustomMessage('Lista de gastos obtenida exitosamente')
  @ApiOperation({
    summary: 'Consultar todos los gastos',
    description:
      'Obtiene una lista completa de todos los gastos registrados en el sistema.',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista de todos los gastos recuperada con éxito.',
    type: [Expense],
  })
  findAll() {
    return this.expensesService.findAll();
  }

  @Get('summary')
  @ApiOperation({
    summary: 'Resumen de gastos',
    description:
      'Devuelve el total general de gastos y el desglose acumulado por tipo de gasto.',
  })
  @ApiResponse({
    status: 200,
    description: 'Resumen de gastos recuperado con éxito.',
    type: ExpenseSummaryDto,
  })
  async summary(
    @Query() query: ExpenseSummaryQueryDto,
  ): Promise<ExpenseSummaryDto> {
    const summary: ExpenseSummaryDto =
      await this.expensesService.getSummary(query);
    return summary;
  }

  @Get(':id')
  @CustomMessage('Gasto encontrado exitosamente')
  @ApiOperation({
    summary: 'Consultar un gasto por su ID',
    description:
      'Recupera la información detallada de un gasto específico utilizando su identificador único.',
  })
  @ApiParam({
    name: 'id',
    description: 'Identificador único del gasto (UUID)',
    type: String,
  })
  @ApiResponse({
    status: 200,
    description: 'Gasto encontrado y devuelto con éxito.',
    type: Expense,
  })
  @ApiResponse({
    status: 404,
    description: 'Gasto no encontrado en el sistema.',
  })
  findOne(@Param('id') id: string) {
    return this.expensesService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Actualizar la información de un gasto',
    description:
      'Modifica los datos de un gasto existente identificado por su ID.',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del gasto a actualizar (UUID)',
    type: String,
  })
  @ApiResponse({
    status: 200,
    description: 'El gasto ha sido actualizado exitosamente.',
    type: Expense,
  })
  @ApiResponse({
    status: 404,
    description: 'Gasto no encontrado para actualizar.',
  })
  update(@Param('id') id: string, @Body() updateExpenseDto: UpdateExpenseDto) {
    return this.expensesService.update(id, updateExpenseDto);
  }

  @Patch(':id/aprobar')
  @RequirePermission('expenses:approve')
  @ApiOperation({
    summary: 'Aprobar un gasto en el Diario Contable',
    description:
      'Marca el gasto como aprobado en el Diario Contable del mes. No modifica montos ni el ledger financiero.',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del gasto a aprobar (UUID)',
    type: String,
  })
  @ApiResponse({
    status: 200,
    description: 'El gasto ha sido aprobado exitosamente.',
    type: Expense,
  })
  @ApiResponse({
    status: 404,
    description: 'Gasto no encontrado para aprobar.',
  })
  @ApiResponse({
    status: 403,
    description: 'Sin permiso expenses:approve o sin acceso a la tienda.',
  })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: JwtPayload | MasterJwtPayload,
    @GetAbility() ability: TenantAbility,
  ) {
    return this.expensesService.approve(id, user, ability);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Eliminar un registro de gasto',
    description:
      'Remueve permanentemente un gasto del sistema mediante su identificador.',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del gasto a eliminar (UUID)',
    type: String,
  })
  @ApiResponse({
    status: 204,
    description: 'El gasto ha sido eliminado exitosamente.',
  })
  @ApiResponse({
    status: 404,
    description: 'Gasto no encontrado para eliminar.',
  })
  remove(@Param('id') id: string) {
    return this.expensesService.remove(id);
  }
}
