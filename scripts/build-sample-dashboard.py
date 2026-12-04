"""Builds public/sample-dashboard.xlsx: a made-up KPI dashboard used by the "Try the sample" button and by the tests.

Run: python3 scripts/build-sample-dashboard.py   (needs XlsxWriter and Pillow; the built file is committed, so the tests do not)

Every number is invented. The workbook is made to look like a dashboard someone built by hand in Excel, and to exercise what the
slide reader has to handle: merged cells, fills, borders, fonts, number formats (currency in millions, percentages, dates,
coloured up/down arrows), formulas with saved results, a combination chart with a second axis, a doughnut, a bar chart, a
stacked column chart, a pie, a picture, a text box, conditional formatting, a hidden sheet, and a sheet that is only a chart.
"""

import io
import math
import os
import sys

import xlsxwriter
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'sample-dashboard.xlsx')

MONTHS = ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01']
REVENUE = [3_620_000, 3_750_000, 4_010_000, 3_880_000, 4_050_000, 4_120_000, 4_020_000, 4_150_000, 4_230_000]
TARGET = [3_700_000, 3_700_000, 3_900_000, 3_900_000, 4_000_000, 4_100_000, 4_150_000, 4_150_000, 4_200_000]
MARGIN = [0.382, 0.389, 0.395, 0.391, 0.398, 0.404, 0.409, 0.411, 0.418]
NEW_CUST = [352, 371, 398, 384, 402, 415, 418, 427, 439]
RETURNING = [1610, 1642, 1688, 1701, 1734, 1760, 1795, 1820, 1851]
CHURN = [0.026, 0.025, 0.024, 0.025, 0.023, 0.023, 0.022, 0.021, 0.020]
DEALS = [395, 401, 418, 409, 421, 428, 412, 431, 442]

REGIONS = [
    # name, revenue Q3, target Q3, margin, customers
    ('North America', 4_310_000, 4_200_000, 0.436, 742),
    ('Europe', 3_180_000, 3_300_000, 0.401, 598),
    ('India', 2_460_000, 2_250_000, 0.428, 811),
    ('Asia Pacific', 1_620_000, 1_700_000, 0.389, 402),
    ('Latin America', 830_000, 1_050_000, 0.352, 233),
]
PRODUCTS = [('Analytics Suite', 3_920_000), ('Data Platform', 3_110_000), ('Content Studio', 2_240_000), ('Learning Hub', 1_680_000), ('Support Plus', 1_450_000)]

NAVY = '#1F2A44'
INK = '#1D2433'
MUTED = '#6B7385'
PAGE = '#F3F5F9'
LINE = '#DCE1EA'
GREEN = '#1E8E5A'
RED = '#C8423B'
ACCENT = '#2F6FDE'


def logo_png() -> bytes:
    """A small made-up logo: a rounded square with three rising bars."""
    size = 96
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=22, fill=(47, 111, 222, 255))
    for i, h in enumerate((30, 46, 62)):
        x = 20 + i * 22
        d.rounded_rectangle((x, 78 - h, x + 14, 78), radius=4, fill=(255, 255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return buf.getvalue()


def main() -> None:
    from datetime import datetime

    wb = xlsxwriter.Workbook(OUT)
    wb.set_properties({'title': 'Sales performance dashboard (sample)', 'author': 'Hand globe', 'comments': 'Made-up numbers for testing.'})

    f = lambda **kw: wb.add_format({'font_name': 'Calibri', **kw})
    page = f(bg_color=PAGE)
    title = f(bold=True, font_size=20, font_color='#FFFFFF', bg_color=NAVY, valign='vcenter', indent=1)
    subtitle = f(italic=True, font_size=10, font_color='#C9D2E3', bg_color=NAVY, valign='top', indent=1)
    card_label = f(font_size=9, font_color=MUTED, bg_color='#FFFFFF', bold=True, indent=1, valign='bottom', top=1, left=1, right=1, border_color=LINE)
    card_mid = dict(font_color=INK, bg_color='#FFFFFF', bold=True, font_size=22, indent=1, valign='vcenter', left=1, right=1, border_color=LINE)
    card_money_m = f(num_format='$#,##0.0,,"M"', **card_mid)
    card_pct = f(num_format='0.0%', **card_mid)
    card_int = f(num_format='#,##0', **card_mid)
    card_money = f(num_format='$#,##0', **card_mid)
    card_foot = dict(font_size=9, bg_color='#FFFFFF', indent=1, valign='top', bottom=1, left=1, right=1, border_color=LINE)
    delta_good_up = f(num_format='[Color10]▲ 0.0%" vs Q2";[Red]▼ 0.0%" vs Q2";0.0%" vs Q2"', **card_foot)
    delta_good_down = f(num_format='[Red]▲ 0.0%" vs Q2";[Color10]▼ 0.0%" vs Q2";0.0%" vs Q2"', **card_foot)
    section = f(bold=True, font_size=11, font_color=INK, bg_color=PAGE)
    note = f(italic=True, font_size=9, font_color=MUTED, bg_color=PAGE)

    # The tabs, in the order Excel shows them. They are filled in below, in whatever order is convenient.
    dash = wb.add_worksheet('Dashboard')
    regions = wb.add_worksheet('Regions')
    monthly = wb.add_worksheet('Monthly')
    trend = wb.add_chartsheet('Revenue trend')
    prod = wb.add_worksheet('Lists')

    # ------------------------------------------------------------------ Monthly (the data the charts use)
    head = f(bold=True, font_color='#FFFFFF', bg_color=NAVY, border=1, border_color=NAVY, align='center', valign='vcenter', text_wrap=True)
    date_f = f(num_format='mmm yyyy', border=1, border_color=LINE)
    money_f = f(num_format='$#,##0', border=1, border_color=LINE)
    pct_f = f(num_format='0.0%', border=1, border_color=LINE)
    int_f = f(num_format='#,##0', border=1, border_color=LINE)
    band = lambda base: wb.add_format({'font_name': 'Calibri', **base, 'bg_color': '#EEF2F8'})
    date_b = band({'num_format': 'mmm yyyy', 'border': 1, 'border_color': LINE})
    money_b = band({'num_format': '$#,##0', 'border': 1, 'border_color': LINE})
    pct_b = band({'num_format': '0.0%', 'border': 1, 'border_color': LINE})
    int_b = band({'num_format': '#,##0', 'border': 1, 'border_color': LINE})
    monthly.set_row(0, 34)
    heads = ['Month', 'Revenue', 'Target', 'Gross margin', 'New customers', 'Returning customers', 'Churn rate', 'Deals won', 'Avg deal size']
    monthly.write_row(0, 0, heads, head)
    monthly.set_column(0, 0, 12)
    monthly.set_column(1, 2, 13)
    monthly.set_column(3, 8, 12)
    for i, m in enumerate(MONTHS):
        r = i + 1
        banded = i % 2 == 1
        monthly.write_datetime(r, 0, datetime.strptime(m, '%Y-%m-%d'), date_b if banded else date_f)
        monthly.write_number(r, 1, REVENUE[i], money_b if banded else money_f)
        monthly.write_number(r, 2, TARGET[i], money_b if banded else money_f)
        monthly.write_number(r, 3, MARGIN[i], pct_b if banded else pct_f)
        monthly.write_number(r, 4, NEW_CUST[i], int_b if banded else int_f)
        monthly.write_number(r, 5, RETURNING[i], int_b if banded else int_f)
        monthly.write_number(r, 6, CHURN[i], pct_b if banded else pct_f)
        monthly.write_number(r, 7, DEALS[i], int_b if banded else int_f)
        monthly.write_formula(r, 8, f'=B{r + 1}/H{r + 1}', money_b if banded else money_f, round(REVENUE[i] / DEALS[i], 6))
    monthly.freeze_panes(1, 1)

    # ------------------------------------------------------------------ Regions
    regions.hide_gridlines(2)
    regions.set_column(0, 0, 2)
    regions.set_column(1, 1, 18)
    regions.set_column(2, 6, 13)
    regions.set_column(7, 7, 2)
    regions.set_row(1, 30)
    regions.merge_range('B2:G2', 'Revenue by region, Q3 FY2026', f(bold=True, font_size=16, font_color=INK, valign='vcenter'))
    regions.write('B3', 'Made-up numbers for testing', f(italic=True, font_size=9, font_color=MUTED))
    regions.set_row(4, 30)
    regions.write_row('B5', ['Region', 'Revenue', 'Target', 'vs target', 'Gross margin', 'Customers'], head)
    name_f = f(border=1, border_color=LINE, indent=1)
    vs_f = f(num_format='[Color10]+0.0%;[Red]-0.0%;0.0%', border=1, border_color=LINE, align='right')
    for i, (name, rev, tgt, mar, cust) in enumerate(REGIONS):
        r = 5 + i
        regions.write_string(r, 1, name, name_f)
        regions.write_number(r, 2, rev, money_f)
        regions.write_number(r, 3, tgt, money_f)
        regions.write_formula(r, 4, f'=C{r + 1}/D{r + 1}-1', vs_f, rev / tgt - 1)
        regions.write_number(r, 5, mar, pct_f)
        regions.write_number(r, 6, cust, int_f)
    total_r = 5 + len(REGIONS)
    tot = dict(bold=True, top=2, bottom=1, left=1, right=1, border_color=INK, bg_color='#E4E9F2')
    regions.write_string(total_r, 1, 'Total', f(indent=1, **tot))
    rev_sum = sum(x[1] for x in REGIONS)
    tgt_sum = sum(x[2] for x in REGIONS)
    regions.write_formula(total_r, 2, f'=SUM(C6:C{total_r})', f(num_format='$#,##0', **tot), rev_sum)
    regions.write_formula(total_r, 3, f'=SUM(D6:D{total_r})', f(num_format='$#,##0', **tot), tgt_sum)
    regions.write_formula(total_r, 4, f'=C{total_r + 1}/D{total_r + 1}-1', f(num_format='[Color10]+0.0%;[Red]-0.0%;0.0%', align='right', **tot), rev_sum / tgt_sum - 1)
    w_margin = sum(x[1] * x[3] for x in REGIONS) / rev_sum
    regions.write_formula(total_r, 5, f'=SUMPRODUCT(C6:C{total_r},F6:F{total_r})/C{total_r + 1}', f(num_format='0.0%', **tot), w_margin)
    regions.write_formula(total_r, 6, f'=SUM(G6:G{total_r})', f(num_format='#,##0', **tot), sum(x[4] for x in REGIONS))
    regions.conditional_format(f'G6:G{total_r}', {'type': 'data_bar', 'bar_color': '#9DB9EE', 'bar_solid': True})
    pie = wb.add_chart({'type': 'pie'})
    pie.add_series({
        'name': 'Customers by region',
        'categories': f'=Regions!$B$6:$B${total_r}',
        'values': f'=Regions!$G$6:$G${total_r}',
        'data_labels': {'percentage': True},
        'points': [{'fill': {'color': c}} for c in ('#2F6FDE', '#6C9BEF', '#1E8E5A', '#F2A93B', '#C8423B')],
    })
    pie.set_title({'name': 'Customers by region', 'name_font': {'size': 12, 'bold': True, 'color': INK}})
    pie.set_legend({'position': 'right'})
    regions.insert_chart('B13', pie, {'x_scale': 1.35, 'y_scale': 1.0})

    # ------------------------------------------------------------------ Dashboard
    dash.activate()
    dash.hide_gridlines(2)
    dash.set_column(0, 0, 2, page)
    dash.set_column(1, 15, 9.5, page)
    dash.set_column(16, 16, 2, page)
    for r in range(0, 44):
        dash.set_row(r, None, page)
    dash.set_row(1, 36)
    dash.set_row(2, 20)
    dash.merge_range('B2:P2', 'Sales performance dashboard', title)
    dash.merge_range('B3:P3', 'FY2026 · Q3 (July to September) · made-up numbers for testing', subtitle)
    dash.insert_image('O2', 'logo.png', {'image_data': io.BytesIO(logo_png()), 'x_scale': 0.42, 'y_scale': 0.42, 'x_offset': 52, 'y_offset': 6, 'object_position': 3, 'description': 'Logo'})

    # five KPI cards, three columns each, on rows 5 to 7
    q3 = slice(6, 9)
    q2 = slice(3, 6)
    rev_q3, rev_q2 = sum(REVENUE[q3]), sum(REVENUE[q2])
    mar_q3 = sum(r * m for r, m in zip(REVENUE[q3], MARGIN[q3])) / rev_q3
    mar_q2 = sum(r * m for r, m in zip(REVENUE[q2], MARGIN[q2])) / rev_q2
    new_q3, new_q2 = sum(NEW_CUST[q3]), sum(NEW_CUST[q2])
    churn_q3, churn_q2 = sum(CHURN[q3]) / 3, sum(CHURN[q2]) / 3
    deal_q3, deal_q2 = rev_q3 / sum(DEALS[q3]), rev_q2 / sum(DEALS[q2])
    cards = [
        ('REVENUE', '=SUM(Monthly!B8:B10)', rev_q3, card_money_m, '=B6/SUM(Monthly!B5:B7)-1', rev_q3 / rev_q2 - 1, delta_good_up),
        ('GROSS MARGIN', '=SUMPRODUCT(Monthly!B8:B10,Monthly!D8:D10)/B6', mar_q3, card_pct, None, mar_q3 - mar_q2, delta_good_up),
        ('NEW CUSTOMERS', '=SUM(Monthly!E8:E10)', new_q3, card_int, '=H6/SUM(Monthly!E5:E7)-1', new_q3 / new_q2 - 1, delta_good_up),
        ('CHURN RATE', '=AVERAGE(Monthly!G8:G10)', churn_q3, card_pct, None, churn_q3 - churn_q2, delta_good_down),
        ('AVG DEAL SIZE', '=SUM(Monthly!B8:B10)/SUM(Monthly!H8:H10)', deal_q3, card_money, '=N6/(SUM(Monthly!B5:B7)/SUM(Monthly!H5:H7))-1', deal_q3 / deal_q2 - 1, delta_good_up),
    ]
    dash.set_row(4, 22, page)
    dash.set_row(5, 34, page)
    dash.set_row(6, 20, page)
    for i, (label, formula, value, fmt, dformula, dvalue, dfmt) in enumerate(cards):
        c0 = 1 + i * 3
        dash.merge_range(4, c0, 4, c0 + 2, label, card_label)
        dash.merge_range(5, c0, 5, c0 + 2, '', fmt)
        dash.write_formula(5, c0, formula, fmt, value)
        dash.merge_range(6, c0, 6, c0 + 2, '', dfmt)
        cell = xlsxwriter.utility.xl_rowcol_to_cell(5, c0)
        if dformula is None:
            # margin and churn: the change in percentage points, said as a plain difference
            prev = '=SUMPRODUCT(Monthly!B5:B7,Monthly!D5:D7)/SUM(Monthly!B5:B7)' if label == 'GROSS MARGIN' else '=AVERAGE(Monthly!G5:G7)'
            dformula = f'={cell}-({prev[1:]})'
        dash.write_formula(6, c0, dformula, dfmt, dvalue)

    dash.write('B9', 'Revenue and margin by month', section)
    dash.write('J9', 'Revenue by region, Q3', section)

    # 1. combination: revenue columns and target line on the first axis, gross margin line on a second axis
    combo = wb.add_chart({'type': 'column'})
    combo.add_series({'name': '=Monthly!$B$1', 'categories': '=Monthly!$A$2:$A$10', 'values': '=Monthly!$B$2:$B$10', 'fill': {'color': ACCENT}, 'gap': 60})
    # one line chart holding both lines (XlsxWriter combines a single chart): target on the first axis, margin on a second
    lines = wb.add_chart({'type': 'line'})
    lines.add_series({'name': '=Monthly!$C$1', 'categories': '=Monthly!$A$2:$A$10', 'values': '=Monthly!$C$2:$C$10', 'line': {'color': '#9AA3B5', 'width': 1.75, 'dash_type': 'dash'}, 'marker': {'type': 'none'}})
    lines.add_series({'name': '=Monthly!$D$1', 'categories': '=Monthly!$A$2:$A$10', 'values': '=Monthly!$D$2:$D$10', 'y2_axis': True, 'line': {'color': '#F2A93B', 'width': 2.5}, 'marker': {'type': 'circle', 'size': 5, 'fill': {'color': '#F2A93B'}, 'border': {'color': '#FFFFFF'}}})
    combo.combine(lines)
    combo.set_title({'none': True})
    combo.set_x_axis({'num_format': 'mmm', 'major_tick_mark': 'none', 'line': {'color': LINE}})
    combo.set_y_axis({'num_format': '$#,##0.0,,"M"', 'min': 0, 'major_gridlines': {'visible': True, 'line': {'color': '#E6EAF1'}}, 'line': {'none': True}})
    lines.set_y2_axis({'num_format': '0%', 'min': 0.3, 'max': 0.45, 'line': {'none': True}})
    combo.set_legend({'position': 'bottom'})
    combo.set_chartarea({'border': {'color': LINE}})
    dash.insert_chart('B10', combo, {'x_offset': 0, 'y_offset': 4, 'x_scale': 1.17, 'y_scale': 1.0})

    # 2. doughnut: revenue by region
    dough = wb.add_chart({'type': 'doughnut'})
    dough.add_series({
        'name': 'Revenue by region',
        'categories': f'=Regions!$B$6:$B${total_r}',
        'values': f'=Regions!$C$6:$C${total_r}',
        'points': [{'fill': {'color': c}} for c in ('#2F6FDE', '#6C9BEF', '#1E8E5A', '#F2A93B', '#C8423B')],
        'data_labels': {'percentage': True, 'font': {'color': '#FFFFFF', 'bold': True}},
    })
    dough.set_hole_size(55)
    dough.set_title({'none': True})
    dough.set_legend({'position': 'right'})
    dough.set_chartarea({'border': {'color': LINE}})
    dash.insert_chart('J10', dough, {'x_offset': 0, 'y_offset': 4, 'x_scale': 0.98, 'y_scale': 1.0})

    dash.write('B26', 'Top products by revenue, Q3', section)
    dash.write('J26', 'New and returning customers', section)

    # 3. bar: top products
    bars = wb.add_chart({'type': 'bar'})
    prod.write_row(0, 0, ['Product', 'Revenue Q3'])
    for i, (name, rev) in enumerate(PRODUCTS):
        prod.write_string(i + 1, 0, name)
        prod.write_number(i + 1, 1, rev)
    prod.hide()
    bars.add_series({'name': 'Revenue Q3', 'categories': '=Lists!$A$2:$A$6', 'values': '=Lists!$B$2:$B$6', 'fill': {'color': '#1E8E5A'}, 'gap': 50, 'data_labels': {'value': True, 'num_format': '$#,##0.0,,"M"'}})
    bars.set_title({'none': True})
    bars.set_x_axis({'num_format': '$#,##0,,"M"', 'min': 0, 'major_gridlines': {'visible': True, 'line': {'color': '#E6EAF1'}}, 'line': {'none': True}})
    bars.set_y_axis({'reverse': True, 'major_tick_mark': 'none', 'line': {'color': LINE}})
    bars.set_legend({'none': True})
    bars.set_chartarea({'border': {'color': LINE}})
    dash.insert_chart('B27', bars, {'x_offset': 0, 'y_offset': 4, 'x_scale': 1.17, 'y_scale': 1.0})

    # 4. stacked columns: new and returning customers
    stack = wb.add_chart({'type': 'column', 'subtype': 'stacked'})
    stack.add_series({'name': '=Monthly!$F$1', 'categories': '=Monthly!$A$2:$A$10', 'values': '=Monthly!$F$2:$F$10', 'fill': {'color': '#9DB9EE'}, 'gap': 70})
    stack.add_series({'name': '=Monthly!$E$1', 'categories': '=Monthly!$A$2:$A$10', 'values': '=Monthly!$E$2:$E$10', 'fill': {'color': ACCENT}})
    stack.set_title({'none': True})
    stack.set_x_axis({'num_format': 'mmm', 'major_tick_mark': 'none', 'line': {'color': LINE}})
    stack.set_y_axis({'num_format': '#,##0', 'min': 0, 'major_gridlines': {'visible': True, 'line': {'color': '#E6EAF1'}}, 'line': {'none': True}})
    stack.set_legend({'position': 'bottom'})
    stack.set_chartarea({'border': {'color': LINE}})
    dash.insert_chart('J27', stack, {'x_offset': 0, 'y_offset': 4, 'x_scale': 0.98, 'y_scale': 1.0})

    dash.write('B43', 'Source: Monthly and Regions sheets. All numbers are made up for testing.', note)
    dash.insert_textbox('L42', 'Sample data: not real', {'width': 190, 'height': 28, 'font': {'color': '#6B7385', 'size': 9, 'italic': True}, 'align': {'vertical': 'middle', 'horizontal': 'center'}, 'fill': {'color': '#FFFFFF'}, 'line': {'color': LINE}})

    # ------------------------------------------------------------------ a sheet that is only a chart
    area = wb.add_chart({'type': 'area'})
    area.add_series({'name': '=Monthly!$B$1', 'categories': '=Monthly!$A$2:$A$10', 'values': '=Monthly!$B$2:$B$10', 'fill': {'color': '#9DB9EE', 'transparency': 25}, 'line': {'color': ACCENT, 'width': 2}})
    area.add_series({'name': '=Monthly!$C$1', 'categories': '=Monthly!$A$2:$A$10', 'values': '=Monthly!$C$2:$C$10', 'fill': {'none': True}, 'line': {'color': '#6B7385', 'width': 1.5, 'dash_type': 'dash'}})
    area.set_title({'name': 'Revenue against target, January to September 2026'})
    area.set_x_axis({'num_format': 'mmm yyyy'})
    area.set_y_axis({'num_format': '$#,##0.0,,"M"', 'min': 3_000_000})
    area.set_legend({'position': 'bottom'})
    trend.set_chart(area)

    wb.close()
    print('wrote', os.path.relpath(OUT))


if __name__ == '__main__':
    sys.exit(main())
