#include <QApplication>
#include <QBoxLayout>
#include <QLabel>
#include <QPushButton>
#include <QWidget>
#include <deque>
#include <vector>

namespace {

int argc = 1;
char name[] = "spar-native";
char *argv[] = {name, nullptr};

QApplication *app = nullptr;
std::vector<QWidget *> widgets{nullptr};
std::deque<int> clicks;

int remember(QWidget *widget) {
  widgets.push_back(widget);
  return static_cast<int>(widgets.size() - 1);
}

QWidget *at(int id) {
  return id > 0 && id < static_cast<int>(widgets.size()) ? widgets[id] : nullptr;
}

}

extern "C" {

int qt_init() {
  app = app ? app : new QApplication(argc, argv);
  return 1;
}

int qt_box(int vertical) {
  auto *widget = new QWidget();
  widget->setLayout(vertical ? static_cast<QLayout *>(new QVBoxLayout()) : new QHBoxLayout());
  return remember(widget);
}

int qt_label(const char *text) { return remember(new QLabel(QString::fromUtf8(text))); }

int qt_button(const char *text) {
  auto *button = new QPushButton(QString::fromUtf8(text));
  const int id = remember(button);
  QObject::connect(button, &QPushButton::clicked, [id]() { clicks.push_back(id); });
  return id;
}

void qt_add(int parent, int child) {
  auto *box = at(parent);
  auto *widget = at(child);
  if (!box || !widget || !box->layout()) return;
  box->layout()->addWidget(widget);
}

void qt_set_text(int id, const char *text) {
  const QString value = QString::fromUtf8(text);
  if (auto *label = qobject_cast<QLabel *>(at(id))) label->setText(value);
  if (auto *button = qobject_cast<QPushButton *>(at(id))) button->setText(value);
}

void qt_set_name(int id, const char *text) {
  if (auto *widget = at(id)) widget->setAccessibleName(QString::fromUtf8(text));
}

void qt_show(int id, const char *title) {
  auto *widget = at(id);
  if (!widget) return;
  widget->setWindowTitle(QString::fromUtf8(title));
  widget->show();
}

void qt_close(int id) {
  auto *widget = at(id);
  if (!widget) return;
  widget->hide();
  widget->deleteLater();
  widgets[id] = nullptr;
}

int qt_open() {
  return std::count_if(widgets.begin() + 1, widgets.end(),
                       [](QWidget *w) { return w && w->isWindow() && w->isVisible(); });
}

void qt_pump() {
  if (app) QApplication::processEvents(QEventLoop::AllEvents, 5);
}

int qt_next_click() {
  if (clicks.empty()) return 0;
  const int id = clicks.front();
  clicks.pop_front();
  return id;
}

void qt_click(int id) {
  if (auto *button = qobject_cast<QPushButton *>(at(id))) button->click();
}

int qt_grab(int id, const char *path) {
  auto *widget = at(id);
  return widget ? widget->grab().save(QString::fromUtf8(path)) : 0;
}

const char *qt_text(int id) {
  static QByteArray held;
  auto *label = qobject_cast<QLabel *>(at(id));
  auto *button = qobject_cast<QPushButton *>(at(id));
  held = label ? label->text().toUtf8() : button ? button->text().toUtf8() : QByteArray();
  return held.constData();
}

}
