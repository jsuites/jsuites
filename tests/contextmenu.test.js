const jSuites = require('../dist/jsuites');

describe('contextmenu', () => {
    describe('open and close', () => {
        beforeEach(() => {
            jest.useFakeTimers();
        });

        afterEach(() => {
            jest.restoreAllMocks();
            jest.useRealTimers();
        });

        test('listens for mousewheel only while open', () => {
            const add = jest.spyOn(window, 'addEventListener');
            const remove = jest.spyOn(window, 'removeEventListener');
            const menu = jSuites.contextmenu(document.createElement('div'));
            expect(add).not.toHaveBeenCalledWith('mousewheel', expect.any(Function));

            menu.open({ x: 0, y: 0 });
            jest.runOnlyPendingTimers();
            expect(window.jSuitesStateControl).toContain(menu);
            const [, listener] = add.mock.calls.find(([type]) => type === 'mousewheel');

            window.dispatchEvent(new Event('mousewheel'));
            expect(menu.isOpened()).toBe(false);
            expect(remove).toHaveBeenCalledWith('mousewheel', listener);
            expect(jSuites.contextmenu.current).toBeNull();
            expect(window.jSuitesStateControl).not.toContain(menu);
        });

        test('reopening or replacing a menu leaves only the active menu tracked', () => {
            const first = jSuites.contextmenu(document.createElement('div'));
            const second = jSuites.contextmenu(document.createElement('div'));
            const point = { x: 0, y: 0 };

            first.open(point);
            first.open(point);
            second.open(point);
            first.close();
            jest.runOnlyPendingTimers();
            expect(first.isOpened()).toBe(false);
            expect(jSuites.contextmenu.current).toBe(second);
            expect(window.jSuitesStateControl).toEqual([second]);

            window.dispatchEvent(new Event('mousewheel'));
            expect(second.isOpened()).toBe(false);
            expect(window.jSuitesStateControl).toEqual([]);
        });
    });

    test('contextmenu instance', () => {
        document.body.innerHTML = '<div id="myDiv"></div>';
        let div = document.getElementById('myDiv')

        let cm = jSuites.contextmenu(div, {
            items: [
                {
                    title: 'Select All',
                    shortcut: 'Ctrl + A',
                    tooltip: 'Method to Select All Text',
                },
            ],
        })

        expect(document.body.innerHTML).toContain('Select All')
        expect(document.body.innerHTML).toContain('Ctrl + A')
        expect(document.body.innerHTML).toContain('Method to Select All Text')
    });

    test.skip('contextmenu onclick', () => {
        document.body.innerHTML = '<div id="myDiv"></div>';
        let div = document.getElementById('myDiv')
        let Clicou = false;
        let Copiou = false;
        let cm = jSuites.contextmenu(div, {
            items: [
                {
                    title: 'Copy',
                    shortcut: 'Ctrl + C',
                    onclick: function () {
                        Copiou = true
                    },
                    tooltip: 'Method to copy the text',
                },
            ],
            onclick: function () {
                Clicou = true
            }
        })
        expect(Clicou).toBe(false)
        expect(Copiou).toBe(false)
        let divs = document.querySelectorAll("div")

        divs[2].click()
        expect(Clicou).toBe(true)

        let a = document.querySelectorAll("a")[2]

        a.click()

        expect(Copiou).toBe(true)
    });
});