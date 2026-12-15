import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grandfit/main.dart';

void main() {
  testWidgets('offline screen offers a retry', (tester) async {
    var retried = false;
    await tester.pumpWidget(MaterialApp(home: OfflineView(onRetry: () => retried = true)));
    expect(find.text('Нет подключения к интернету'), findsOneWidget);
    await tester.tap(find.text('Повторить'));
    expect(retried, isTrue);
  });
}
