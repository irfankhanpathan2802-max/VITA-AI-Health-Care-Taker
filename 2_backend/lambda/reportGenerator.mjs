/**
 * AWS Lambda Handler: VitaCare Background Nutrition Report Generator
 * Deploy on Node.js 20.x runtime. Invoked by backend lambdaService.js for
 * weekly/monthly nutrition aggregation workloads.
 */
export const handler = async (event) => {
  const { reportType = 'weekly', daysData = [], target = {} } = event || {};
  const targetCalories = Number(target?.calories) || 2000;
  const targetProtein = Number(target?.proteinGrams) || 60;
  const targetFiber = Number(target?.fiberGrams) || 30;

  let loggedDays = 0;
  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFats = 0;
  let totalFiber = 0;

  const dailyBreakdown = daysData.map((day) => {
    const meals = Array.isArray(day.meals) ? day.meals : [];
    const dayTotals = meals.reduce(
      (acc, m) => ({
        calories: acc.calories + (Number(m.totalNutrition?.calories) || 0),
        proteinGrams: acc.proteinGrams + (Number(m.totalNutrition?.proteinGrams) || 0),
        carbsGrams: acc.carbsGrams + (Number(m.totalNutrition?.carbsGrams) || 0),
        fatsGrams: acc.fatsGrams + (Number(m.totalNutrition?.fatsGrams) || 0),
        fiberGrams: acc.fiberGrams + (Number(m.totalNutrition?.fiberGrams) || 0),
      }),
      { calories: 0, proteinGrams: 0, carbsGrams: 0, fatsGrams: 0, fiberGrams: 0 }
    );

    if (meals.length > 0) {
      loggedDays += 1;
      totalCalories += dayTotals.calories;
      totalProtein += dayTotals.proteinGrams;
      totalCarbs += dayTotals.carbsGrams;
      totalFats += dayTotals.fatsGrams;
      totalFiber += dayTotals.fiberGrams;
    }

    return {
      date: day.date,
      dayName: day.dayName,
      mealsCount: meals.length,
      hasData: meals.length > 0,
      ...dayTotals,
    };
  });

  const avgCalories = loggedDays > 0 ? Math.round(totalCalories / loggedDays) : 0;
  const avgProtein = loggedDays > 0 ? Math.round((totalProtein / loggedDays) * 10) / 10 : 0;
  const avgCarbs = loggedDays > 0 ? Math.round((totalCarbs / loggedDays) * 10) / 10 : 0;
  const avgFats = loggedDays > 0 ? Math.round((totalFats / loggedDays) * 10) / 10 : 0;
  const avgFiber = loggedDays > 0 ? Math.round((totalFiber / loggedDays) * 10) / 10 : 0;

  const underrepresented = [];
  if (loggedDays > 0 && avgProtein < targetProtein * 0.8) underrepresented.push('Protein');
  if (loggedDays > 0 && avgFiber < targetFiber * 0.8) underrepresented.push('Fiber');

  return {
    statusCode: 200,
    body: JSON.stringify({
      report: {
        reportType,
        generatedBy: 'aws-lambda',
        daysTracked: loggedDays,
        totalDays: daysData.length,
        hasData: loggedDays > 0,
        averages: {
          calories: avgCalories,
          proteinGrams: avgProtein,
          carbsGrams: avgCarbs,
          fatsGrams: avgFats,
          fiberGrams: avgFiber,
        },
        targets: {
          calories: targetCalories,
          proteinGrams: targetProtein,
          fiberGrams: targetFiber,
        },
        underrepresentedNutrients: underrepresented,
        dailyBreakdown,
        disclaimer:
          'Report values are estimates derived strictly from confirmed user-logged meals and do not constitute medical diagnosis.',
      },
    }),
  };
};
