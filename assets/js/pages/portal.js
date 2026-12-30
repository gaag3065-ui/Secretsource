document.addEventListener('DOMContentLoaded', async () => {
    const categoryNames = {
        all: 'ส่วนงาน',
        insurance: 'งานประกัน',
        people: 'งานบุคลากร',
        assets: 'งานทรัพย์สิน',
        wellbeing: 'งานสุขภาวะ',
        transport: 'งานการเดินทาง'
    };

    const insurancePermissions = [
        'SearchData',
        'CreateTreatment',
        'ViewHistory',
        'EditTreatment',
        'DeleteTreatment',
        'UploadFiles',
        'ViewAllHistory',
        'ExportHistoryReport'
    ];

const services = [
    {
        id: 'internal-support',
        category: 'people',
        title: 'สนับสนุนกิจการภายใน',
        shortTitle: 'สนับสนุนกิจการภายใน',
        description: 'ติดตามข้อความ LINE OA และงานสนับสนุนกิจการภายใน',
        icon: 'message',
        color: '#06a86b',
        soft: '#e9fbf3',
        tags: [],
        // กดการ์ดแล้วเปิดหน้าเลือกงาน (Monitoring / งาน GA) — หน้านั้นส่ง postMessage open-task กลับมาเปิดงานจริง
        directOpen: true,
        directTask: 'hub',
        tasks: [
            {
                route: 'hub',
                title: 'สนับสนุนกิจการภายใน',
                icon: 'message',
                page: 'internal-support.html?v=20261103-1'
            },
            {
                route: 'monitoring',
                title: 'Monitoring',
                icon: 'message',
                page: 'monitoring.html?v=20261230-observer'
            },
            {
                route: 'ga-work',
                title: 'งาน GA',
                icon: 'users',
                page: 'ga-work.html?v=20261104-3'
            },
            {
                route: 'exec-dashboard',
                title: 'แดชบอร์ดผู้บริหาร',
                icon: 'users',
                page: 'exec-dashboard.html?v=20261110-3'
            }
        ]
    },
    {
        id: 'insurance',
        category: 'insurance',
        title: 'งานประกันและการรักษา',
        shortTitle: 'งานประกัน',
        description: 'เปิดเคส บันทึกผลการรักษา และดูประวัติการเบิกประกัน',
        icon: 'shield',
        color: '#635bff',
        soft: '#efedff',
        tags: [],
        // รวม 3 หน้า (เปิดเคส / อัปเดต-ปิดเคส / ประวัติ) เป็นหน้าเดียวเลื่อนต่อกัน — กดเมนูหลักครั้งเดียวเปิดเลย
        directOpen: true,
        tasks: [
            {
                route: 'insurance-all',
                title: 'งานประกันทั้งหมด',
                icon: 'shield',
                page:
                    'search.html?v=20261229-continue' +
                    '#all'
            }
        ]
    },
    {
        id: 'accommodation',
        category: 'people',
        title: 'ห้องพักพนักงาน',
        shortTitle: 'ห้องพักพนักงาน',
        description: 'ค้นหาและจัดการห้องพักพนักงานทุกพื้นที่',
        icon: 'building',
        color: '#087f74',
        soft: '#e5f7f4',
        tags: [],
        // กดการ์ดแล้วเข้า "จัดการห้องพักพนักงาน" ทันที ไม่แสดงรายการเมนูย่อยด้านซ้าย
        // ("ตรวจรับห้องพัก" เข้าจากปุ่ม "เช่าที่พักใหม่" ในหน้านั้น — ส่ง postMessage open-task มา)
        directOpen: true,
        directTask: 'room-search',
        tasks: [
            {
                route: 'room-search',
                // หัวหน้าเป็นภาพรวมจาก Google Sheet (เดิมเป็นเมนู "ภาพรวมที่พัก (Google Sheet)" แยก)
                title: 'จัดการห้องพักพนักงาน',
                icon: 'building',
                page: 'accommodation.html?v=20261230-observer'
            },
            {
                // แบบตรวจรับห้องพัก + รายงานรูปภาพ → PDF (ย้ายมาจากระบบในเครื่อง "ตรวจสอบที่พัก")
                route: 'room-inspection',
                title: 'ตรวจรับห้องพัก',
                icon: 'shield',
                page: 'room-inspection.html?v=20261230-gacenter'
            },
            {
                route: 'building-summary',
                title: 'สรุปรายตึก',
                icon: 'building',
                page: 'building-summary.html?v=20261230-summary'
            }
        ]
    },
    {
        id: 'assets',
        category: 'assets',
        title: 'บริหารทรัพย์สิน',
        shortTitle: 'ทรัพย์สิน',
        description: 'ทะเบียนทรัพย์สิน ติดตามสถานะและการโยกย้าย',
        icon: 'box',
        color: '#2563eb',
        soft: '#eaf2ff',
        tags: [],
        // กดการ์ดแล้วเข้า "ค้นหาทรัพย์สิน" ทันที ไม่แสดงรายการเมนูย่อยด้านซ้าย
        directOpen: true,
        directTask: 'asset-search',
        // หน้าทรัพย์สินมีหัวและปุ่มกลับ/ออกจากระบบของตัวเอง → เปิดเต็มหน้าต่างแทนการฝังในกรอบ
        fullPage: true,
        tasks: [
            {
                route: 'asset-search',
                title: 'ค้นหาทรัพย์สิน',
                icon: 'search',
                page:
                    'assets.html' +
                    '?view=search'
            },
            {
                route: 'asset-pp',
                title: 'ทรัพย์สิน PP',
                icon: 'box',
                page:
                    'assets.html' +
                    '?area=PP'
            },
            {
                route: 'asset-sl',
                title: 'ทรัพย์สิน SL',
                icon: 'box',
                page:
                    'assets.html' +
                    '?area=SL'
            },
            {
                route: 'asset-ge',
                title: 'ทรัพย์สิน GE',
                icon: 'box',
                page:
                    'assets.html' +
                    '?area=GE'
            }
        ]
    },
    {
        id: 'medication',
        category: 'wellbeing',
        title: 'จัดการยา',
        shortTitle: 'จัดการยา',
        description: 'ระบบจัดการยาและเวชภัณฑ์ (เตรียมเปิดใช้งาน)',
        icon: 'health',
        color: '#d92d20',
        soft: '#fff0ee',
        tags: [],
        planned: true,
        tasks: [
            {
                route: 'pending',
                title: 'รอดำเนินการ',
                icon: 'health',
                planned: true,
                page: ''
            }
        ]
    },
    {
        id: 'fitness',
        category: 'wellbeing',
        title: 'ออกกำลังกายและฟิตเนส 15 ครั้ง',
        shortTitle: 'ออกกำลังกายและฟิตเนส',
        description: 'ตรวจรูปและข้อมูลออกกำลังกาย 15 ครั้ง / กิจกรรม 30 วัน / ฟิตเนสรายเดือนของพนักงาน',
        icon: 'health',
        color: '#e04f9a',
        soft: '#fff0f7',
        tags: [],
        // หลังบ้านของหน้าพนักงาน exercise.html (ย้ายมาจาก Google Apps Script เดิม) — กดการ์ดแล้วเปิดเลย
        directOpen: true,
        tasks: [
            {
                route: 'fitness-admin',
                title: 'ออกกำลังกายและฟิตเนส 15 ครั้ง',
                icon: 'health',
                page: 'fitness-admin.html?v=20261102-1'
            }
        ]
    },
    {
        id: 'transport',
        category: 'transport',
        title: 'รถรับส่งพนักงาน',
        shortTitle: 'รถรับส่งพนักงาน',
        description: 'ระบบรถรับส่งพนักงาน (เตรียมเปิดใช้งาน)',
        icon: 'bus',
        color: '#c26a12',
        soft: '#fff5e8',
        tags: [],
        planned: true,
        tasks: [
            {
                route: 'pending',
                title: 'รอดำเนินการ',
                icon: 'bus',
                planned: true,
                page: ''
            }
        ]
    },
    {
        id: 'staff-management',
        category: 'people',
        title: 'จัดการพนักงาน',
        shortTitle: 'จัดการพนักงาน',
        description: 'รายชื่อพนักงานจากข้อมูลเบื้องต้น จัดงาน มอบหมาย และติดตามงานของพนักงานแต่ละคน',
        icon: 'users',
        color: '#4f46e5',
        soft: '#eef0ff',
        tags: [],
        directOpen: true,
        tasks: [
            {
                route: 'staff-management',
                title: 'จัดการพนักงาน',
                icon: 'users',
                page: 'staff-management.html?v=20261104-5'
            }
        ]
    }
];

const elements = {
    serviceGrid:
        document.getElementById(
            'serviceGrid'
        ),
    serviceSearch:
        document.getElementById(
            'serviceSearch'
        ),
    emptyState:
        document.getElementById(
            'emptyState'
        ),
    secondCategoryTitle:
        document.getElementById(
            'secondCategoryTitle'
        ),
    selectedServiceDetail:
        document.getElementById(
            'selectedServiceDetail'
        ),
    catalogView:
        document.getElementById(
            'catalogView'
        ),
    workspaceView:
        document.getElementById(
            'workspaceView'
        ),
    workspaceFrame:
        document.getElementById(
            'workspaceFrame'
        ),
    workspaceLoading:
        document.getElementById(
            'workspaceLoading'
        ),
    workspaceTitle:
        document.getElementById(
            'workspaceTitle'
        ),
    workspaceSubtitle:
        document.getElementById(
            'workspaceSubtitle'
        ),
    workspaceExternalLink:
        document.getElementById(
            'workspaceExternalLink'
        ),
    accommodationReportTopbarButton:
        document.getElementById(
            'accommodationReportTopbarButton'
        ),
    sidebarScrim:
        document.getElementById(
            'sidebarScrim'
        ),
    secondarySidebar:
        document.getElementById(
            'secondarySidebar'
        )
};

    let sessionUser = {};
    let permissions = {};
    let activeCategory = 'all';
    let selectedServiceId = null;
    let showReadyOnly = false;
    let activeTaskIndex = null;

    function iconMarkup(iconName) {
        return `
            <svg aria-hidden="true">
                <use href="#icon-${iconName}"></use>
            </svg>
        `;
    }

    function getBasePage(page) {
        return String(page || '').split(/[?#]/, 1)[0];
    }

    function isAdminSession() {
        return String(sessionUser.role || '')
            .trim()
            .toUpperCase() === 'ADMIN';
    }

    function canAccessPage(page) {
        const basePage = getBasePage(page);

        // หน้าสรุปรายตึกแยก: เฉพาะคนที่ได้สิทธิ์ดูอย่างนั้นอย่างเดียว (คนที่เห็นห้องพักทั้งหมดเปิดจากในหน้าห้องพักอยู่แล้ว)
        if (basePage === 'building-summary.html') {
            return !isAdminSession() && permissions.ViewBuildingSummary === true && permissions.ManageAccommodation !== true;
        }

        if (isAdminSession()) {
            return true;
        }

        if (basePage === 'search.html') {
            return insurancePermissions.some(
                permission => permissions[permission] === true
            );
        }

if (basePage === 'accommodation.html') {
    return (
        permissions.ManageAccommodation ===
        true
    );
}

if (basePage === 'fitness-admin.html') {
    return permissions.ManageFitness === true;
}

if (basePage === 'room-inspection.html') {
    // หน้าตรวจรับเป็นหน้ากรอกข้อมูล ผู้สังเกตการณ์ (ดูอย่างเดียว) ไม่ต้องเห็น
    return permissions.ManageAccommodation === true
        && String(sessionUser.role || '').trim().toUpperCase() !== 'OBSERVER';
}

if (basePage === 'assets.html') {
    return permissions.ViewAssets === true;
}

if (basePage === 'staff-management.html') {
    return permissions.ManageStaff === true;
}

if (basePage === 'internal-support.html') {
    return permissions.ViewMonitoring === true || permissions.ManageStaff === true;
}

if (basePage === 'exec-dashboard.html') {
    return permissions.ViewExecutive === true;
}

if (basePage === 'ga-work.html') {
    return permissions.ManageWorkflow === true;
}

if (basePage === 'monitoring.html') {
    return permissions.ViewMonitoring === true;
}

return false;
    }

    function getServiceState(service) {
        if (service.planned) {
            return {
                label: 'เตรียมระบบ',
                className: 'is-planned'
            };
        }

        const accessible = service.tasks.some(task => canAccessPage(task.page));

        if (!accessible) {
            return {
                label: 'ไม่มีสิทธิ์',
                className: 'is-locked'
            };
        }

        return {
            label: 'พร้อมใช้งาน',
            className: ''
        };
    }

    function matchesCurrentFilters(service) {
        const query = elements.serviceSearch.value.trim().toLowerCase();

        const matchesCategory =
            activeCategory === 'all' ||
            service.category === activeCategory;

        const matchesReady =
            !showReadyOnly ||
            getServiceState(service).label === 'พร้อมใช้งาน';

        const searchText = [
            service.title,
            service.shortTitle,
            service.description,
            ...service.tags,
            ...service.tasks.map(task => task.title)
        ]
            .join(' ')
            .toLowerCase();

        return (
            matchesCategory &&
            matchesReady &&
            (!query || searchText.includes(query))
        );
    }

    function renderServiceCards() {
        const visibleServices = services.filter(matchesCurrentFilters);

        elements.serviceGrid.innerHTML = visibleServices
            .map(service => {
                const state = getServiceState(service);
                const selectedClass =
                    service.id === selectedServiceId
                        ? ' is-selected'
                        : '';

                const taskCount = service.tasks.length
                    ? `${service.tasks.length} รายการงาน`
                    : '— รายการงาน';

                return `
                    <button
                        class="service-card${selectedClass}"
                        type="button"
                        data-service-id="${service.id}"
                        style="
                            --service-color:${service.color};
                            --service-soft:${service.soft};
                        "
                        aria-label="ดูรายละเอียด ${service.title}"
                    >
                        <span class="service-card-header">
                            <span class="service-card-icon">
                                ${iconMarkup(service.icon)}
                            </span>

                            <span class="service-state ${state.className}">
                                ${state.label}
                            </span>
                        </span>

                        <h2>${service.title}</h2>
                        <p class="service-description">${service.description}</p>

                        <span class="service-tags">
                            ${service.tags
                                .map(tag => `<span>${tag}</span>`)
                                .join('')}
                        </span>

                        <span class="service-card-footer">
                            <span>${taskCount}</span>
                            <strong>ดูรายละเอียด →</strong>
                        </span>
                    </button>
                `;
            })
            .join('');

        elements.emptyState.hidden = visibleServices.length > 0;

        elements.serviceGrid
            .querySelectorAll('.service-card')
            .forEach(card => {
                card.addEventListener('click', () => {
                    selectService(card.dataset.serviceId);
                });
            });
    }



function renderDynamicSubmenu(service) {
    elements.selectedServiceDetail.hidden = false;
    elements.selectedServiceDetail.innerHTML = `
        <div
            class="dynamic-submenu-list"
            role="navigation"
            aria-label="${service.shortTitle}"
        >
            ${service.tasks
                .map((task, index) => `
                    <button
                        class="dynamic-submenu-item"
                        type="button"
                        data-task-index="${index}"
                        aria-current="false"
                    >
                        <span
                            class="dynamic-submenu-icon"
                            aria-hidden="true"
                        >
                            ${iconMarkup(
                                task.icon ||
                                service.icon
                            )}
                        </span>

                        <span
                            class="dynamic-submenu-label"
                        >
                            ${task.title}
                        </span>

                        <svg
                            class="dynamic-submenu-arrow"
                            aria-hidden="true"
                        >
                            <use
                                href="#icon-arrow"
                            ></use>
                        </svg>
                    </button>
                `)
                .join('')}
        </div>
    `;

    elements.selectedServiceDetail
        .querySelectorAll(
            '.dynamic-submenu-item'
        )
        .forEach(button => {
            button.addEventListener(
                'click',
                () => {
                    const taskIndex = Number(
                        button.dataset.taskIndex
                    );
                    const task =
                        service.tasks[taskIndex];

                    if (!task) {
                        return;
                    }

                    openTask(
                        service,
                        task,
                        taskIndex
                    );
                }
            );
        });
}

function openSecondarySidebar(serviceId) {
    const service = services.find(
        item => item.id === serviceId
    );

    if (!service) {
        return;
    }

    selectedServiceId = service.id;
    activeTaskIndex = null;

    document.body.classList.add(
        'second-sidebar-open'
    );
    elements.secondarySidebar.setAttribute(
        'aria-hidden',
        'false'
    );

    document
        .querySelectorAll(
            '.first-menu-item[data-service-id]'
        )
        .forEach(button => {
            const isActive =
                button.dataset.serviceId ===
                service.id;

            button.classList.toggle(
                'is-active',
                isActive
            );
            button.setAttribute(
                'aria-expanded',
                String(isActive)
            );
        });

    elements.secondCategoryTitle.textContent =
        service.shortTitle;

    renderDynamicSubmenu(service);
}

function closeSecondarySidebar() {
    selectedServiceId = null;
    activeTaskIndex = null;

    document.body.classList.remove('second-sidebar-open');
    elements.secondarySidebar.setAttribute(
        'aria-hidden',
        'true'
    );

    document
        .querySelectorAll('.first-menu-item[data-service-id]')
        .forEach(button => {
            button.classList.remove('is-active');
            button.setAttribute(
                'aria-expanded',
                'false'
            );
        });

    elements.selectedServiceDetail.hidden = true;
}

// เฉพาะจอมือถือ (ตรงกับ breakpoint ที่สลับเป็นเมนูล้นจอเต็มหน้าใน portal.css) — งานที่
// เลือกได้จริง (ไม่ใช่ planned/เตรียมระบบ และมีสิทธิ์เข้าถึง) ไม่นับรายการที่กดไม่ได้จริง
function getAccessibleTasks(service) {
    return service.tasks.filter(
        task => !task.planned && canAccessPage(task.page)
    );
}

function isMobileNavigationViewport() {
    return window.matchMedia('(max-width: 820px)').matches;
}

// มือถือ: ถ้ากล่องส่วนงานนี้มีงานที่กดได้จริงแค่รายการเดียว ไม่ต้องให้ผ่านหน้าเมนูย่อยที่มี
// ตัวเลือกเดียวให้กดซ้ำอีกครั้ง — เปิดเข้าไปที่งานนั้นให้เลยในคลิกเดียว (เดสก์ท็อปยังคง
// พฤติกรรมเดิม เพราะเมนูย่อยฝั่งนั้นเป็นแผงข้างที่เห็นตลอดอยู่แล้ว ไม่ใช่หน้าล้นจอ) ใช้ร่วมกัน
// ทั้งทางเข้าจากการ์ดหน้าแรกและเมนูแฮมเบอร์เกอร์ (ระดับ 1) — คืนค่า true ถ้าจัดการให้แล้ว
function tryAutoOpenOnlyAccessibleTask(service) {
    // directOpen: ส่วนงานที่รวมเป็นหน้าเดียวแล้ว (เช่น งานประกัน) เปิดตรงในคลิกเดียวทั้งมือถือและเดสก์ท็อป
    if (!isMobileNavigationViewport() && !service.directOpen) {
        return false;
    }

    const accessibleTasks = getAccessibleTasks(service);
    // directTask: มีหลายงานแต่ให้เปิดงานหลักทันที (งานอื่นเปิดจากปุ่มภายในหน้า)
    const directTask = service.directTask &&
        accessibleTasks.find(task => task.route === service.directTask);
    if (!directTask && accessibleTasks.length !== 1) {
        return false;
    }

    const onlyTask = directTask || accessibleTasks[0];
    const taskIndex = service.tasks.indexOf(onlyTask);
    openSecondarySidebar(service.id);
    openTask(service, onlyTask, taskIndex);
    if (service.directOpen && !isMobileNavigationViewport()) {
        // ไม่ต้องแสดงแผงเมนูย่อยที่มีรายการเดียว — ให้พื้นที่หน้างานกว้างขึ้น
        document.body.classList.remove('second-sidebar-open');
        elements.secondarySidebar.setAttribute('aria-hidden', 'true');
    }
    return true;
}

function selectService(serviceId) {
    const service = services.find(
        item => item.id === serviceId
    );

    if (!service) {
        return;
    }

    if (tryAutoOpenOnlyAccessibleTask(service)) {
        renderServiceCards();
        return;
    }

    openSecondarySidebar(service.id);
    renderServiceCards();
}

function closeServiceDetail() {
    closeSecondarySidebar();
    renderServiceCards();
}

function setCategory(category) {
    activeCategory =
        Object.prototype.hasOwnProperty.call(
            categoryNames,
            category
        )
            ? category
            : 'all';

    document
        .querySelectorAll(
            '.filter-button[data-category]'
        )
        .forEach(button => {
            button.classList.toggle(
                'is-active',
                button.dataset.category ===
                    activeCategory
            );
        });

    closeWorkspace();
    closeSecondarySidebar();
    renderServiceCards();
    closeMobileNavigation();
}


// รีเฟรช/เปิดจากที่อยู่ #/บริการ/งาน → กลับเข้างานเดิม (กดกลับหน้าหลักไปแล้วไม่เปิดให้เอง)
function restoreTaskAfterReload() {
    const state = window.history.state;
    if (state?.closed) return;
    const [, serviceId, route] = /^#\/([\w-]+)\/([\w-]+)$/.exec(window.location.hash) || [];
    const service = services.find(item => item.id === serviceId);
    const taskIndex = service ? service.tasks.findIndex(item => item.route === route) : -1;
    const task = service?.tasks[taskIndex];
    if (!task || task.planned || service.fullPage || !getAccessibleTasks(service).includes(task) || !canAccessPage(task.page)) return;
    window.__accRestore = task.route === 'room-search';   // เฉพาะหน้าจัดการห้องพักเท่านั้นที่อ่านธงนี้
    window.history.replaceState({ serviceId, taskIndex }, '');   // ให้ปุ่มกลับหน้าหลักจำได้ว่าปิดแล้ว
    openSecondarySidebar(service.id);
    renderTaskContent(service, task, taskIndex, false);
    if (service.directOpen && !isMobileNavigationViewport()) {
        document.body.classList.remove('second-sidebar-open');
        elements.secondarySidebar.setAttribute('aria-hidden', 'true');
    }
}

function openTask(service, task, taskIndex = 0) {
    window.__accRestore = false;   // ผู้ใช้เปิดงานเอง = เริ่มที่หน้าแรกของงานนั้น
    if (service.fullPage && !task.planned) {
        window.location.href = task.page;
        return;
    }
    renderTaskContent(
        service,
        task,
        taskIndex,
        true
    );
}

function renderTaskContent(
    service,
    task,
    taskIndex,
    updateHistory
) {
    if (
        !task.planned &&
        !canAccessPage(task.page)
    ) {
        alert(
            'บัญชีนี้ไม่มีสิทธิ์เข้าถึงส่วนงานดังกล่าว'
        );
        return;
    }

    activeTaskIndex = taskIndex;

    elements.selectedServiceDetail
        .querySelectorAll('.dynamic-submenu-item')
        .forEach((button, index) => {
            const isActive =
                index === activeTaskIndex;

            button.classList.toggle(
                'is-active',
                isActive
            );
            button.setAttribute(
                'aria-current',
                isActive ? 'page' : 'false'
            );
        });

    if (updateHistory) {
        window.history.pushState(
            {
                serviceId: service.id,
                taskIndex
            },
            '',
            `#/${service.id}/${task.route}`
        );
    } else if (window.history.state?.closed) {
        window.history.replaceState({ serviceId: service.id, taskIndex }, '');   // เปิดกลับด้วยปุ่มย้อนกลับ/เดินหน้า = ใช้งานอยู่อีกครั้ง
    }

    elements.catalogView.hidden = true;
    elements.workspaceView.hidden = false;
    document.getElementById('topbarBackButton').hidden = false;
    elements.workspaceView.classList.toggle(
        'is-open-treatment',
        service.id === 'insurance' &&
        (
            task.route === 'insurance-all'
        )
    );
    elements.workspaceView.classList.toggle(
        'is-self-headered',
        task.page.startsWith('accommodation.html') ||
        task.page.startsWith('monitoring.html')
    );
    elements.workspaceLoading.hidden = false;

    if (elements.accommodationReportTopbarButton) {
        elements.accommodationReportTopbarButton.hidden =
            !task.page.startsWith('accommodation.html');
    }

    elements.workspaceTitle.textContent =
        task.title;
    elements.workspaceSubtitle.textContent =
        service.title;

    elements.workspaceFrame.removeAttribute(
        'srcdoc'
    );

    if (task.planned) {
        elements.workspaceExternalLink.hidden = true;
        elements.workspaceLoading.hidden = true;
        elements.workspaceFrame.src = 'about:blank';
        elements.workspaceFrame.srcdoc = `
            <!doctype html>
            <html lang="th">
                <head>
                    <meta charset="utf-8">
                    <meta
                        name="viewport"
                        content="width=device-width,initial-scale=1"
                    >
                    <style>
                        * {
                            box-sizing: border-box;
                        }

                        html,
                        body {
                            width: 100%;
                            height: 100%;
                            margin: 0;
                        }

                        body {
                            display: grid;
                            place-items: center;
                            background: #f7f8fa;
                            color: #1d2939;
                            font-family:
                                "Noto Sans Thai",
                                Arial,
                                sans-serif;
                        }

                        .pending-card {
                            width: min(420px, calc(100% - 40px));
                            padding: 40px 32px;
                            border: 1px solid #e6e8eb;
                            border-radius: 18px;
                            background: #ffffff;
                            box-shadow:
                                0 12px 35px
                                rgba(16, 24, 40, 0.06);
                            text-align: center;
                        }

                        .pending-icon {
                            display: grid;
                            width: 52px;
                            height: 52px;
                            margin: 0 auto 18px;
                            place-items: center;
                            border-radius: 14px;
                            background: #eef3ff;
                            color: #3370ff;
                            font-size: 24px;
                            font-weight: 700;
                        }

                        h1 {
                            margin: 0 0 8px;
                            font-size: 20px;
                        }

                        p {
                            margin: 0;
                            color: #667085;
                            font-size: 14px;
                        }
                    </style>
                </head>

                <body>
                    <main class="pending-card">
                        <div class="pending-icon">⋯</div>
                        <h1>รอดำเนินการ</h1>
                        <p>
                            ฟังก์ชันนี้อยู่ระหว่างเตรียมระบบ
                        </p>
                    </main>
                </body>
            </html>
        `;

        closeMobileNavigation();
        return;
    }

    elements.workspaceExternalLink.hidden = false;
    elements.workspaceExternalLink.href =
        task.page;
    elements.workspaceFrame.title =
        `${task.title} — ${service.title}`;

    const targetUrl = new URL(
        task.page,
        window.location.href
    );
    const currentUrl = elements.workspaceFrame.src
        ? new URL(
            elements.workspaceFrame.src,
            window.location.href
        )
        : null;
    const isSameWorkspaceDocument =
        currentUrl &&
        currentUrl.pathname === targetUrl.pathname &&
        currentUrl.search === targetUrl.search &&
        elements.workspaceFrame.contentWindow;

    if (isSameWorkspaceDocument) {
        elements.workspaceFrame.contentWindow.location.hash =
            targetUrl.hash;
        elements.workspaceLoading.hidden = true;
    } else {
        elements.workspaceFrame.src = targetUrl.href;
    }

    closeMobileNavigation();
}

    function closeWorkspace() {
        window.__accRestore = false;
        // จำว่าผู้ใช้กลับหน้าหลักแล้ว: รีเฟรชหลังจากนี้ต้องอยู่หน้าหลัก ไม่ใช่ถูกพากลับเข้างานเดิม
        if (window.history.state?.serviceId) window.history.replaceState({ ...window.history.state, closed: true }, '');
        if (elements.accommodationReportTopbarButton) {
            elements.accommodationReportTopbarButton.hidden = true;
        }
        elements.workspaceFrame.src = 'about:blank';
        elements.workspaceView.classList.remove(
            'is-open-treatment',
            'is-self-headered'
        );
        elements.workspaceView.hidden = true;
        elements.catalogView.hidden = false;
        document.getElementById('topbarBackButton').hidden = true;
    }

    function openMobileNavigation() {
        document.body.classList.add('sidebar-open');
    }

    function closeMobileNavigation() {
        // เดิมปิดแค่เมนูหลัก (ระดับ 1) เท่านั้น — พอเปิดเมนูย่อย (ระดับ 2) แล้วกดเลือกงานจริง
        // renderTaskContent() เรียกฟังก์ชันนี้เพื่อเก็บเมนูให้หมด แต่เมนูย่อยไม่ถูกปิดไปด้วย
        // จอมือถือเลยถูกเมนูย่อยบังพื้นที่ทำงานทั้งหมดค้างอยู่ตลอด (กดเข้าไปแล้วไม่พับเก็บ)
        // แก้ให้ปิดทั้งสองระดับ โดยไม่ล้างค่า selectedServiceId/activeTaskIndex ที่ยังใช้อยู่
        // (ต่างจาก closeSecondarySidebar() ที่รีเซ็ตค่าด้วย ซึ่งไม่เหมาะตรงนี้เพราะเพิ่งเลือกงานไป)
        document.body.classList.remove('sidebar-open', 'second-sidebar-open');
        elements.secondarySidebar.setAttribute('aria-hidden', 'true');
    }

    async function logout() {
        const confirmed = confirm('ยืนยันการออกจากระบบหรือไม่');

        if (!confirmed) {
            return;
        }

        if (typeof window.performSecureLogout === 'function') {
            await window.performSecureLogout();
            return;
        }

        sessionStorage.clear();
        window.location.replace('index.html');
    }

    async function loadSession() {
        const authFetch =
            typeof window.authFetch === 'function'
                ? window.authFetch
                : window.fetch.bind(window);

        const apiBaseUrl =
            window.APP_CONFIG?.API_BASE_URL || '';

        const response = await authFetch(
            `${apiBaseUrl}/api/session`
        );

        if (!response.ok) {
            throw new Error('Session invalid');
        }

        const data = await response.json();

        sessionUser = data.user || {};
        permissions = data.permissions || {};

        // บัญชีผู้บริหาร: ไม่ให้เห็นหน้าหลักระบบ GA — ส่งไปแดชบอร์ดผู้บริหารทันที
        if (typeof window.isExecutiveOnly === 'function' && window.isExecutiveOnly(permissions, sessionUser.role)) {
            window.location.replace('exec-dashboard.html');
            throw new Error('EXECUTIVE_REDIRECT');
        }
        // บัญชี HR: ส่งไปหน้า HR ที่พักพนักงานทันที
        if (typeof window.isHrOnly === 'function' && window.isHrOnly(permissions, sessionUser.role)) {
            window.location.replace('hr-housing.html');
            throw new Error('HR_REDIRECT');
        }
    }

    function updateAccountInformation() {
        const displayName =
            sessionUser.username ||
            sessionUser.name ||
            sessionUser.employeeName ||
            'ผู้ใช้งาน';

        const isAdmin = isAdminSession();

        // ปุ่มไปหน้าจัดการสิทธิ์ STAFF (แสดงเฉพาะ ADMIN — หน้า admin.html ตรวจซ้ำอีกชั้น)
        const adminButton = document.getElementById('adminPermissionButton');
        if (adminButton) adminButton.hidden = !isAdmin;

        document.getElementById('accountName').textContent =
            displayName;

        document.getElementById('accountRole').textContent =
            isAdmin ? 'ผู้ดูแลระบบ' : 'ผู้ใช้งานทั่วไป';

        document.getElementById('accountAvatar').textContent =
            String(displayName)
                .trim()
                .slice(0, 2)
                .toUpperCase() || 'GA';
    }

document
    .querySelectorAll('.first-menu-item[data-service-id]')
    .forEach(button => {
        button.addEventListener('click', () => {
            const serviceId = button.dataset.serviceId;
            const clickedService = services.find(item => item.id === serviceId);
            const isAlreadyOpen =
                !clickedService?.directOpen &&
                selectedServiceId === serviceId &&
                document.body.classList.contains(
                    'second-sidebar-open'
                );

            if (isAlreadyOpen) {
                closeSecondarySidebar();
                return;
            }

            // ทางเข้าจากเมนูแฮมเบอร์เกอร์ (ระดับ 1) เป็นอีกจุดที่ไม่ได้ผ่าน selectService()
            // เรียกตัวช่วยเดียวกันซ้ำอีกจุดด้วย เพื่อให้พฤติกรรมตรงกันไม่ว่าจะเข้าทางไหน
            // (การ์ดหน้าแรก หรือเมนูแฮมเบอร์เกอร์)
            const service = services.find(item => item.id === serviceId);
            if (service && tryAutoOpenOnlyAccessibleTask(service)) {
                return;
            }

            openSecondarySidebar(serviceId);
        });
    });

document
    .querySelectorAll('.filter-button[data-category]')
    .forEach(button => {
        button.addEventListener('click', () => {
            setCategory(button.dataset.category);
        });
    });

    elements.serviceSearch.addEventListener(
        'input',
        renderServiceCards
    );



    document
        .getElementById('workspaceBackButton')
        .addEventListener('click', closeWorkspace);

    // ปุ่มย้อนกลับบนแถบบน (แทนเมนูซ้ายที่ถูกซ่อน) — กลับไปหน้าศูนย์รวมงาน
    document
        .getElementById('topbarBackButton')
        .addEventListener('click', closeWorkspace);

    document
        .getElementById('mobileMenuButton')
        .addEventListener('click', openMobileNavigation);

    elements.sidebarScrim.addEventListener(
        'click',
        closeMobileNavigation
    );

    elements.accommodationReportTopbarButton
        ?.addEventListener('click', async () => {
            const button = elements.accommodationReportTopbarButton;
            const frameWindow = elements.workspaceFrame.contentWindow;

            if (typeof frameWindow?.downloadAccommodationReports !== 'function') {
                alert('หน้าระบบห้องพักยังโหลดไม่เสร็จ กรุณาลองอีกครั้ง');
                return;
            }

            button.disabled = true;
            try {
                await frameWindow.downloadAccommodationReports();
            } finally {
                button.disabled = false;
            }
        });

    document
        .getElementById('logoutButton')
        .addEventListener('click', logout);

    document
        .getElementById('sidebarLogoutButton')
        .addEventListener('click', logout);

    elements.workspaceFrame.addEventListener('load', () => {
        elements.workspaceLoading.hidden = true;
    });

    document.addEventListener('keydown', event => {
        if (
            event.key === '/' &&
            document.activeElement !== elements.serviceSearch &&
            !elements.catalogView.hidden
        ) {
            event.preventDefault();
            elements.serviceSearch.focus();
        }

        if (event.key === 'Escape') {
            closeMobileNavigation();

            if (!elements.workspaceView.hidden) {
                closeWorkspace();
            } else if (!elements.selectedServiceDetail.hidden) {
                closeServiceDetail();
            }
        }
    });

window.addEventListener('popstate', event => {
    const state = event.state;

    if (!state?.serviceId) {
        closeWorkspace();
        return;
    }

    const service = services.find(
        item => item.id === state.serviceId
    );
    const task = service?.tasks?.[state.taskIndex];

    if (!service || !task) {
        return;
    }

    openSecondarySidebar(service.id);
    renderTaskContent(
        service,
        task,
        state.taskIndex,
        false
    );
});

// หน้าจัดการพนักงาน → "เปิดเคสในหน้างานประกัน" ของเรื่องแจ้งรักษา (treatment-intake.js รับเคสให้อัตโนมัติ)
window.addEventListener('message', event => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'open-insurance-intake') return;
    const service = services.find(item => item.tasks?.some(task => task.route === 'insurance-all'));
    const task = service && getAccessibleTasks(service).find(item => item.route === 'insurance-all');
    if (!task) return;
    const [path, hash] = task.page.split('#');
    openTask(service, { ...task, page: `${path}${path.includes('?') ? '&' : '?'}intake=${encodeURIComponent(String(event.data.id || ''))}#${hash || 'all'}` }, service.tasks.indexOf(task));
});

// หน้าในกรอบขอเปิดงานอื่น เช่น ปุ่ม "เช่าที่พักใหม่" → ตรวจรับห้องพัก (เฉพาะงานที่ผู้ใช้มีสิทธิ์)
window.addEventListener('message', event => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'open-task') return;
    const service = services.find(item => item.id === event.data.serviceId);
    const task = service && getAccessibleTasks(service).find(item => item.route === event.data.route);
    if (!task) return;
    openTask(service, task, service.tasks.indexOf(task));
});

window.addEventListener('message', event => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'open-line-conversation') return;

    const service = services.find(item => item.id === 'internal-support');
    const monitoringTask = service?.tasks.find(task => task.route === 'monitoring');
    if (!service || !monitoringTask) return;

    const conversationId = encodeURIComponent(String(event.data.conversationId || ''));
    const channelId = encodeURIComponent(String(event.data.channelId || ''));
    if (!conversationId || !channelId) return;

    openSecondarySidebar(service.id);
    renderTaskContent(
        service,
        { ...monitoringTask, page: `monitoring.html?conversation=${conversationId}&channel=${channelId}` },
        service.tasks.indexOf(monitoringTask),
        true
    );
});

    // ให้ portal-split.js (เปิดหน้าอื่นคู่กับแชท) ใช้รายการส่วนงานและสิทธิ์ชุดเดียวกัน
    window.PortalApi = { services, getAccessibleTasks };

    try {
        await loadSession();
    } catch (error) {
        if (error?.message === 'EXECUTIVE_REDIRECT') return;
        sessionStorage.clear();
        window.location.replace('index.html');
        return;
    }

updateAccountInformation();
renderServiceCards();
restoreTaskAfterReload();

// แถบห้องสนทนา LINE OA ฝังอยู่ในหน้าแคตตาล็อกหลักตายตัว (ไม่ผ่าน canAccessPage ที่ใช้ตอนเปิด
// การ์ดบริการ) เดิมจึงโชว์ให้ทุกบัญชีเห็นเสมอโดยไม่เช็คสิทธิ์เลย — ซ่อนถ้าไม่มี ViewMonitoring
const conversationRail = document.querySelector('.catalog-conversation-rail');
if (conversationRail && !isAdminSession() && permissions.ViewMonitoring !== true) {
    conversationRail.hidden = true;
}
});
